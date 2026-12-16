import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as zod from "zod";

// Exercise the actual shared schemas with real Zod, following the repo's TS test pattern.
const loadedModule = { exports: {} };
const code = ts.transpileModule(
  readFileSync(new URL("./reservations.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
vm.runInNewContext(code, {
  module: loadedModule,
  exports: loadedModule.exports,
  require: (id) => { assert.equal(id, "zod"); return zod; },
});
const {
  createReservationSchema, mockCheckoutSchema, mockPaymentMoneySchema,
  mockPaymentSchema, mockCheckoutResponseSchema,
} = loadedModule.exports;

const request = {
  listingId: "11111111-1111-4111-8111-111111111111",
  quantity: 2,
  idempotencyKey: "22222222-2222-4222-8222-222222222222",
  simulation: "SUCCESS",
};
const payment = {
  ...request,
  id: "33333333-3333-4333-8333-333333333333",
  buyerId: "44444444-4444-4444-8444-444444444444",
  reservationId: "55555555-5555-4555-8555-555555555555",
  unitPrice: "125.50", amount: "251.00", currency: "LKR", isMock: true,
  status: "SUCCEEDED",
  createdAt: "2026-11-13T06:00:00.000Z", updatedAt: "2026-11-13T06:00:00.000Z",
};

for (const simulation of ["SUCCESS", "FAILURE", "CANCEL"]) {
  test(`checkout accepts explicit ${simulation} simulation`, () => {
    assert.ok(mockCheckoutSchema.safeParse({ ...request, simulation }).success);
  });
}
for (const [field, value] of [
  ["amount", "0.01"], ["unitPrice", "0.01"], ["currency", "USD"],
  ["buyerId", payment.buyerId], ["status", "SUCCEEDED"], ["isMock", false],
  ["cardNumber", "not-a-real-card"], ["reservationId", payment.reservationId],
]) {
  test(`checkout rejects client-supplied ${field}`, () => {
    assert.equal(mockCheckoutSchema.safeParse({ ...request, [field]: value }).success, false);
  });
}
for (const [name, patch] of [
  ["missing retry key", { idempotencyKey: undefined }],
  ["invalid retry key", { idempotencyKey: "retry-1" }],
  ["invalid listing ID", { listingId: "listing-1" }],
  ["missing simulation", { simulation: undefined }],
  ["unknown simulation", { simulation: "PAID" }],
  ["zero quantity", { quantity: 0 }],
  ["negative quantity", { quantity: -1 }],
  ["fractional quantity", { quantity: 1.5 }],
  ["string quantity", { quantity: "2" }],
  ["database integer overflow", { quantity: 2147483648 }],
  ["nonfinite quantity", { quantity: Infinity }],
]) {
  test(`checkout rejects ${name}`, () => {
    assert.equal(mockCheckoutSchema.safeParse({ ...request, ...patch }).success, false);
  });
}

test("the existing reservation request remains compatible", () => {
  assert.ok(createReservationSchema.safeParse({ listingId: request.listingId, quantity: 2 }).success);
});

for (const [status, simulation, reservationId, amount, unitPrice] of [
  ["SUCCEEDED", "SUCCESS", payment.reservationId, "251.00", "125.50"],
  ["FAILED", "FAILURE", null, "251.00", "125.50"],
  ["CANCELLED", "CANCEL", null, "251.00", "125.50"],
  ["NOT_REQUIRED", "SUCCESS", payment.reservationId, "0.00", "0.00"],
  ["REFUNDED", "SUCCESS", payment.reservationId, "251.00", "125.50"],
]) {
  test(`response accepts a consistent ${status} result, including a replay`, () => {
    const item = { ...payment, status, simulation, reservationId, amount, unitPrice };
    for (const replayed of [false, true]) {
      assert.ok(mockCheckoutResponseSchema.safeParse({ payment: item, replayed }).success);
    }
  });
}
for (const value of [0, 1.25, "1", "1.0", "1.001", "-1.00", "-0.00", "01.00", "1e2", "NaN", "100000000.00", " 1.00"]) {
  test(`money rejects noncanonical or out-of-range value ${JSON.stringify(value)}`, () => {
    assert.equal(mockPaymentMoneySchema.safeParse(value).success, false);
  });
}

test("money preserves exact cents without floating-point rounding", () => {
  assert.ok(mockPaymentSchema.safeParse({ ...payment, quantity: 3, unitPrice: "0.10", amount: "0.30" }).success);
  assert.ok(mockPaymentSchema.safeParse({ ...payment, quantity: 1, unitPrice: "99999999.99", amount: "99999999.99" }).success);
  assert.equal(mockPaymentSchema.safeParse({ ...payment, unitPrice: "99999999.99", amount: "99999999.99" }).success, false);
});
for (const [name, patch] of [
  ["incorrect total", { amount: "250.99" }],
  ["success without reservation", { reservationId: null }],
  ["failure with reservation", { status: "FAILED", simulation: "FAILURE" }],
  ["cancellation with reservation", { status: "CANCELLED", simulation: "CANCEL" }],
  ["refund without reservation", { status: "REFUNDED", reservationId: null }],
  ["charged free order", { amount: "0.00", unitPrice: "0.00" }],
  ["free order with positive amount", { status: "NOT_REQUIRED" }],
  ["failed free order", { amount: "0.00", unitPrice: "0.00", status: "FAILED", simulation: "FAILURE", reservationId: null }],
  ["wrong simulation", { simulation: "FAILURE" }],
  ["real payment flag", { isMock: false }],
  ["unsupported currency", { currency: "USD" }],
  ["invalid timestamp", { createdAt: "yesterday" }],
  ["unknown payment status", { status: "PENDING" }],
  ["negative quantity", { quantity: -1 }],
  ["overflow quantity", { quantity: 2147483648 }],
]) {
  test(`payment response rejects ${name}`, () => {
    assert.equal(mockPaymentSchema.safeParse({ ...payment, ...patch }).success, false);
  });
}

test("malformed money reports validation errors without throwing in refinements", () => {
  for (const amount of ["NaN", "", "1.001", "-0.00"]) {
    assert.equal(mockPaymentSchema.safeParse({ ...payment, amount }).success, false);
  }
});

test("response requires the replay flag and rejects undeclared payment fields", () => {
  assert.equal(mockCheckoutResponseSchema.safeParse({ payment }).success, false);
  assert.equal(mockPaymentSchema.safeParse({ ...payment, cardNumber: "not-a-real-card" }).success, false);
});
