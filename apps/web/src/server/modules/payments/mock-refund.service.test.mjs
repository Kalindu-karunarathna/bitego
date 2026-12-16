import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function compile(path) {
  return ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function load(code, imports = {}) {
  const loadedModule = { exports: {} };
  vm.runInNewContext(code, {
    module: loadedModule,
    exports: loadedModule.exports,
    require: (id) => {
      assert.ok(id in imports, `Unexpected require: ${id}`);
      return imports[id];
    },
    console,
  });
  return loadedModule.exports;
}

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const refundModule = load(compile("./mock-refund.service.ts"));
const reservationsCode = compile("../reservations/reservations.service.ts");

function decimal(value) {
  return { toFixed: () => value };
}

test("refundMockPaymentsForReservations skips DB queries for an empty list", async () => {
  let called = 0;
  const tx = {
    mockPayment: {
      findMany: async () => { called++; return []; },
      updateMany: async () => { called++; return { count: 0 }; },
    },
  };
  const refunded = await refundModule.refundMockPaymentsForReservations(tx, []);
  assert.equal(refunded.size, 0);
  assert.equal(called, 0);
});

test("refundMockPaymentsForReservations transitions only SUCCEEDED payments to REFUNDED", async () => {
  const rows = [
    { reservationId: "res-paid", status: "SUCCEEDED" },
    { reservationId: "res-free", status: "NOT_REQUIRED" },
    { reservationId: "res-already", status: "REFUNDED" },
  ];
  const updates = [];

  const tx = {
    mockPayment: {
      findMany: async ({ where }) =>
        rows.filter(
          (r) =>
            where.reservationId.in.includes(r.reservationId) &&
            r.status === where.status,
        ),
      updateMany: async ({ where, data }) => {
        updates.push({ where, data });
        let count = 0;
        for (const r of rows) {
          if (
            where.reservationId.in.includes(r.reservationId) &&
            r.status === where.status
          ) {
            r.status = data.status;
            count++;
          }
        }
        return { count };
      },
    },
  };

  const refunded = await refundModule.refundMockPaymentsForReservations(tx, [
    "res-paid",
    "res-free",
    "res-already",
    "res-cash",
  ]);

  assert.equal(refunded.size, 1);
  assert.equal(refunded.has("res-paid"), true);
  assert.equal(refunded.has("res-free"), false);
  assert.equal(refunded.has("res-cash"), false);
  assert.equal(rows[0].status, "REFUNDED");
  assert.equal(rows[1].status, "NOT_REQUIRED");
  assert.equal(rows[2].status, "REFUNDED");
  assert.equal(updates.length, 1);

  // Calling again is idempotent (no second update).
  const second = await refundModule.refundMockPaymentsForReservations(tx, ["res-paid"]);
  assert.equal(second.size, 0);
  assert.equal(updates.length, 1);
});

test("serializeReservationMockPayment formats Decimal amounts and trims currency", () => {
  assert.equal(refundModule.serializeReservationMockPayment(null), null);
  const serialized = refundModule.serializeReservationMockPayment({
    id: "pay-1",
    status: "REFUNDED",
    amount: decimal("251.00"),
    currency: "LKR ",
    isMock: true,
    simulation: "SUCCESS",
  });
  assert.equal(serialized.amount, "251.00");
  assert.equal(serialized.currency, "LKR");
  assert.equal(serialized.status, "REFUNDED");
});

test("cancelReservation refunds SUCCEEDED demo payment and sends refund notice to buyer", async () => {
  const notifications = [];
  let paymentRow = {
    id: "pay-1",
    reservationId: "res-1",
    status: "SUCCEEDED",
    amount: decimal("251.00"),
    currency: "LKR",
    isMock: true,
    simulation: "SUCCESS",
  };

  const tx = {
    reservation: {
      findUnique: async () => ({
        id: "res-1",
        buyerId: "buyer-1",
        listingId: "listing-1",
        quantity: 2,
        status: "CONFIRMED",
        listing: {
          pickupEnd: new Date(Date.now() + 60 * 60 * 1000),
          business: { ownerId: "seller-1" },
        },
      }),
      updateMany: async () => ({ count: 1 }),
      findUniqueOrThrow: async () => ({
        id: "res-1",
        buyerId: "buyer-1",
        listingId: "listing-1",
        status: "CANCELLED",
        mockPayment: paymentRow,
      }),
    },
    foodListing: {
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
    mockPayment: {
      findMany: async ({ where }) =>
        paymentRow.status === where.status &&
        where.reservationId.in.includes(paymentRow.reservationId)
          ? [{ reservationId: paymentRow.reservationId }]
          : [],
      updateMany: async ({ data }) => {
        paymentRow = { ...paymentRow, status: data.status };
        return { count: 1 };
      },
    },
  };

  const reservationsService = load(reservationsCode, {
    "node:crypto": { randomInt: () => 1 },
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma: { $transaction: async (fn) => fn(tx) } },
    "@/server/modules/notifications/notify": {
      notify: async (n) => { notifications.push(n); },
    },
    "@/server/modules/payments/mock-refund.service": refundModule,
  });

  const cancelled = await reservationsService.cancelReservation("res-1", "buyer-1");
  assert.equal(cancelled.mockPayment.status, "REFUNDED");
  assert.equal(cancelled.mockPayment.amount, "251.00");
  assert.equal(notifications.length, 2);
  assert.ok(notifications[0].message.includes("demo payment has been refunded"));
});

test("cancelReservation leaves free NOT_REQUIRED payment unrefunded and sends standard notice", async () => {
  const notifications = [];
  const paymentRow = {
    id: "pay-free",
    reservationId: "res-free",
    status: "NOT_REQUIRED",
    amount: decimal("0.00"),
    currency: "LKR",
    isMock: true,
    simulation: "SUCCESS",
  };

  const tx = {
    reservation: {
      findUnique: async () => ({
        id: "res-free",
        buyerId: "buyer-1",
        listingId: "listing-1",
        quantity: 1,
        status: "CONFIRMED",
        listing: {
          pickupEnd: new Date(Date.now() + 60 * 60 * 1000),
          business: { ownerId: "seller-1" },
        },
      }),
      updateMany: async () => ({ count: 1 }),
      findUniqueOrThrow: async () => ({
        id: "res-free",
        buyerId: "buyer-1",
        listingId: "listing-1",
        status: "CANCELLED",
        mockPayment: paymentRow,
      }),
    },
    foodListing: {
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
    mockPayment: {
      findMany: async () => [],
      updateMany: async () => {
        throw new Error("should not update NOT_REQUIRED payment");
      },
    },
  };

  const reservationsService = load(reservationsCode, {
    "node:crypto": { randomInt: () => 1 },
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma: { $transaction: async (fn) => fn(tx) } },
    "@/server/modules/notifications/notify": {
      notify: async (n) => { notifications.push(n); },
    },
    "@/server/modules/payments/mock-refund.service": refundModule,
  });

  const cancelled = await reservationsService.cancelReservation("res-free", "buyer-1");
  assert.equal(cancelled.mockPayment.status, "NOT_REQUIRED");
  assert.equal(notifications[0].message.includes("refunded"), false);
});

