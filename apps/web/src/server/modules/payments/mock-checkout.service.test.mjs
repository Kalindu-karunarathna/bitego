import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { z } from "zod";

function compile(path) {
  return ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function load(code, imports, globals = {}) {
  const loadedModule = { exports: {} };
  vm.runInNewContext(code, {
    module: loadedModule,
    exports: loadedModule.exports,
    require: (id) => {
      assert.ok(id in imports, `Unexpected require: ${id}`);
      return imports[id];
    },
    console,
    ...globals,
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

function decimal(str) {
  const cents = BigInt(str.replace(".", ""));
  return {
    toFixed(dp) {
      assert.equal(dp, 2);
      const sign = cents < 0n ? "-" : "";
      const abs = cents < 0n ? -cents : cents;
      const whole = abs / 100n;
      const frac = (abs % 100n).toString().padStart(2, "0");
      return `${sign}${whole}.${frac}`;
    },
    mul(qty) {
      const total = cents * BigInt(qty);
      const whole = total / 100n;
      const frac = (total % 100n).toString().padStart(2, "0");
      return decimal(`${whole}.${frac}`);
    },
  };
}

const shared = load(compile("../../../../../../packages/shared/src/reservations.ts"), { zod: { z } });
const serviceCode = compile("./mock-checkout.service.ts");
const routeCode = compile("../../../app/api/v1/reservations/checkout/route.ts");

const BUYER_ID = "44444444-4444-4444-8444-444444444444";
const SELLER_ID = "77777777-7777-4777-8777-777777777777";
const LISTING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_LISTING_ID = "99999999-9999-4999-8999-999999999999";
const IDEMPOTENCY_KEY = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";
const RESERVATION_ID = "55555555-5555-4555-8555-555555555555";

function makeListing(overrides = {}) {
  return {
    id: LISTING_ID,
    status: "ACTIVE",
    audience: "EVERYONE",
    quantityAvailable: 5,
    price: decimal("125.50"),
    pickupEnd: new Date(Date.now() + 60 * 60 * 1000),
    business: { ownerId: SELLER_ID, status: "ACTIVE" },
    category: { b2bSuitability: "SUITABLE", isActive: true },
    ...overrides,
  };
}

function makeInput(overrides = {}) {
  return {
    listingId: LISTING_ID,
    quantity: 2,
    idempotencyKey: IDEMPOTENCY_KEY,
    simulation: "SUCCESS",
    ...overrides,
  };
}

function setup({
  listing = makeListing(),
  buyerBusiness = { status: "ACTIVE" },
  existingReservation = null,
  existingPayment = null,
  updateCount = 1,
  onReservationCreate,
  onPaymentCreate,
  onNotify,
  concurrentReloadPayment = null,
} = {}) {
  let currentListing = listing ? { ...listing } : null;
  let storedPayment = existingPayment;
  const createdReservations = [];
  const createdPayments = [];
  const notifications = [];
  const stockUpdates = [];
  const listingStatusUpdates = [];

  const tx = {
    foodListing: {
      findUnique: async ({ where, select }) => {
        if (!currentListing || where.id !== currentListing.id) return null;
        if (select?.quantityAvailable) {
          return { quantityAvailable: currentListing.quantityAvailable };
        }
        return currentListing;
      },
      updateMany: async ({ data }) => {
        stockUpdates.push(data);
        if (updateCount === 1 && currentListing) {
          currentListing = {
            ...currentListing,
            quantityAvailable: currentListing.quantityAvailable - data.quantityAvailable.decrement,
          };
        }
        return { count: updateCount };
      },
      update: async ({ data }) => {
        listingStatusUpdates.push(data);
        if (currentListing) currentListing = { ...currentListing, ...data };
        return currentListing;
      },
    },
    business: {
      findUnique: async () => buyerBusiness,
    },
    reservation: {
      findFirst: async () => existingReservation,
      create: async ({ data }) => {
        if (onReservationCreate) await onReservationCreate(data);
        const row = { id: RESERVATION_ID, ...data };
        createdReservations.push(row);
        return row;
      },
    },
    mockPayment: {
      create: async ({ data }) => {
        if (onPaymentCreate) await onPaymentCreate(data);
        const now = new Date("2026-11-13T06:00:00.000Z");
        const row = {
          id: PAYMENT_ID,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        storedPayment = row;
        createdPayments.push(row);
        return row;
      },
    },
  };

  let findUniqueCalls = 0;
  const prisma = {
    mockPayment: {
      findUnique: async () => {
        findUniqueCalls++;
        if (findUniqueCalls > 1 && concurrentReloadPayment) {
          return concurrentReloadPayment;
        }
        return storedPayment;
      },
    },
    $transaction: async (fn) => fn(tx),
  };

  const service = load(serviceCode, {
    "node:crypto": { randomInt: () => 42 },
    "@bitego/shared": shared,
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": {
      notify: async (n) => {
        notifications.push(n);
        if (onNotify) await onNotify(n);
      },
    },
  });

  return {
    ...service,
    createdReservations,
    createdPayments,
    notifications,
    stockUpdates,
    listingStatusUpdates,
    getListing: () => currentListing,
  };
}

const rejectsCode = (promise, code, status) =>
  assert.rejects(promise, (e) => e.code === code && e.status === status);

test("paid SUCCESS decrements stock, creates reservation and payment, and notifies buyer and seller", async () => {
  const s = setup({ listing: makeListing({ quantityAvailable: 2 }) });
  const res = await s.processMockCheckout(makeInput({ quantity: 2 }), { id: BUYER_ID, role: "CUSTOMER" });

  assert.equal(res.replayed, false);
  assert.equal(res.payment.status, "SUCCEEDED");
  assert.equal(res.payment.simulation, "SUCCESS");
  assert.equal(res.payment.unitPrice, "125.50");
  assert.equal(res.payment.amount, "251.00");
  assert.equal(res.payment.reservationId, RESERVATION_ID);
  assert.equal(s.stockUpdates.length, 1);
  assert.equal(s.listingStatusUpdates.length, 1);
  assert.equal(s.listingStatusUpdates[0].status, "SOLD_OUT");
  assert.equal(s.createdReservations.length, 1);
  assert.equal(s.createdReservations[0].pickupCode, "000042");
  assert.equal(s.notifications.length, 2);
  assert.deepEqual(
    s.notifications.map((n) => [n.userId, n.type]),
    [[BUYER_ID, "RESERVATION_CONFIRMED"], [SELLER_ID, "NEW_RESERVATION"]],
  );
});

test("free SUCCESS derives NOT_REQUIRED status, creates reservation, and notifies both parties", async () => {
  const s = setup({ listing: makeListing({ price: decimal("0.00") }) });
  const res = await s.processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" });

  assert.equal(res.replayed, false);
  assert.equal(res.payment.status, "NOT_REQUIRED");
  assert.equal(res.payment.unitPrice, "0.00");
  assert.equal(res.payment.amount, "0.00");
  assert.equal(res.payment.reservationId, RESERVATION_ID);
  assert.equal(s.createdReservations.length, 1);
  assert.equal(s.notifications.length, 2);
});

for (const simulation of ["FAILURE", "CANCEL"]) {
  test(`free order rejects ${simulation} before creating any payment or reservation`, async () => {
    const s = setup({ listing: makeListing({ price: decimal("0.00") }) });
    await rejectsCode(
      s.processMockCheckout(makeInput({ simulation }), { id: BUYER_ID, role: "CUSTOMER" }),
      "FREE_ORDER_SIMULATION_INVALID",
      400,
    );
    assert.equal(s.createdPayments.length, 0);
    assert.equal(s.createdReservations.length, 0);
    assert.equal(s.stockUpdates.length, 0);
    assert.equal(s.notifications.length, 0);
  });
}

for (const [simulation, expectedStatus] of [["FAILURE", "FAILED"], ["CANCEL", "CANCELLED"]]) {
  test(`paid ${simulation} records attempt without touching stock, reservations, or notifications`, async () => {
    const s = setup();
    const res = await s.processMockCheckout(makeInput({ simulation }), { id: BUYER_ID, role: "CUSTOMER" });

    assert.equal(res.replayed, false);
    assert.equal(res.payment.status, expectedStatus);
    assert.equal(res.payment.simulation, simulation);
    assert.equal(res.payment.reservationId, null);
    assert.equal(res.payment.amount, "251.00");
    assert.equal(s.stockUpdates.length, 0);
    assert.equal(s.createdReservations.length, 0);
    assert.equal(s.notifications.length, 0);
  });
}

test("idempotency replay returns persisted outcome without touching stock or notifications", async () => {
  const persisted = {
    id: PAYMENT_ID,
    buyerId: BUYER_ID,
    listingId: LISTING_ID,
    reservationId: RESERVATION_ID,
    idempotencyKey: IDEMPOTENCY_KEY,
    quantity: 2,
    unitPrice: decimal("125.50"),
    amount: decimal("251.00"),
    currency: "LKR",
    isMock: true,
    simulation: "SUCCESS",
    status: "REFUNDED",
    createdAt: new Date("2026-11-13T06:00:00.000Z"),
    updatedAt: new Date("2026-11-13T06:05:00.000Z"),
  };
  // Even if listing is now missing/sold out, replay must still return the persisted record.
  const s = setup({ listing: null, existingPayment: persisted });
  const res = await s.processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" });

  assert.equal(res.replayed, true);
  assert.equal(res.payment.status, "REFUNDED");
  assert.equal(s.stockUpdates.length, 0);
  assert.equal(s.createdReservations.length, 0);
  assert.equal(s.notifications.length, 0);
});

for (const [name, patch] of [
  ["different listing", { listingId: OTHER_LISTING_ID }],
  ["different quantity", { quantity: 3 }],
  ["different simulation", { simulation: "FAILURE" }],
]) {
  test(`idempotency conflict rejects key reuse with ${name}`, async () => {
    const persisted = {
      id: PAYMENT_ID,
      buyerId: BUYER_ID,
      listingId: LISTING_ID,
      reservationId: RESERVATION_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
      quantity: 2,
      unitPrice: decimal("125.50"),
      amount: decimal("251.00"),
      currency: "LKR",
      isMock: true,
      simulation: "SUCCESS",
      status: "SUCCEEDED",
      createdAt: new Date("2026-11-13T06:00:00.000Z"),
      updatedAt: new Date("2026-11-13T06:00:00.000Z"),
    };
    const s = setup({ existingPayment: persisted });
    await rejectsCode(
      s.processMockCheckout(makeInput(patch), { id: BUYER_ID, role: "CUSTOMER" }),
      "IDEMPOTENCY_CONFLICT",
      409,
    );
  });
}

test("handles concurrent duplicate idempotency key P2002 by reloading existing payment", async () => {
  const persisted = {
    id: PAYMENT_ID,
    buyerId: BUYER_ID,
    listingId: LISTING_ID,
    reservationId: RESERVATION_ID,
    idempotencyKey: IDEMPOTENCY_KEY,
    quantity: 2,
    unitPrice: decimal("125.50"),
    amount: decimal("251.00"),
    currency: "LKR",
    isMock: true,
    simulation: "SUCCESS",
    status: "SUCCEEDED",
    createdAt: new Date("2026-11-13T06:00:00.000Z"),
    updatedAt: new Date("2026-11-13T06:00:00.000Z"),
  };
  const s = setup({
    concurrentReloadPayment: persisted,
    onPaymentCreate: async () => {
      throw { code: "P2002", meta: { target: ["buyer_id", "idempotency_key"] } };
    },
  });
  const res = await s.processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" });
  assert.equal(res.replayed, true);
  assert.equal(res.payment.id, PAYMENT_ID);
  assert.equal(s.notifications.length, 0);
});

test("retries pickup code collision and succeeds on next attempt", async () => {
  let attempts = 0;
  const s = setup({
    onReservationCreate: async () => {
      attempts++;
      if (attempts === 1) {
        throw { code: "P2002", meta: { target: ["pickup_code"] } };
      }
    },
  });
  const res = await s.processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" });
  assert.equal(attempts, 2);
  assert.equal(res.replayed, false);
  assert.equal(res.payment.status, "SUCCEEDED");
});

test("rejects totals exceeding Decimal(10,2) before writing", async () => {
  const s = setup({ listing: makeListing({ price: decimal("99999999.99"), quantityAvailable: 5 }) });
  await rejectsCode(
    s.processMockCheckout(makeInput({ quantity: 2 }), { id: BUYER_ID, role: "CUSTOMER" }),
    "AMOUNT_OUT_OF_RANGE",
    422,
  );
  assert.equal(s.createdPayments.length, 0);
  assert.equal(s.stockUpdates.length, 0);
});

test("enforces ownership, eligibility, B2B restrictions, and active reservation guards", async () => {
  await rejectsCode(
    setup({ listing: null }).processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" }),
    "LISTING_NOT_FOUND",
    404,
  );
  await rejectsCode(
    setup().processMockCheckout(makeInput(), { id: SELLER_ID, role: "BUSINESS" }),
    "OWN_LISTING",
    403,
  );
  await rejectsCode(
    setup({ buyerBusiness: { status: "PENDING" } }).processMockCheckout(makeInput(), {
      id: BUYER_ID,
      role: "BUSINESS",
    }),
    "BUSINESS_NOT_APPROVED",
    403,
  );
  await rejectsCode(
    setup({ listing: makeListing({ category: { b2bSuitability: "RESTRICTED", isActive: true } }) })
      .processMockCheckout(makeInput(), { id: BUYER_ID, role: "BUSINESS" }),
    "B2B_CATEGORY_RESTRICTED",
    403,
  );
  await rejectsCode(
    setup({ listing: makeListing({ audience: "BUSINESSES_ONLY" }) })
      .processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" }),
    "AUDIENCE_RESTRICTED",
    403,
  );
  await rejectsCode(
    setup({ existingReservation: { id: RESERVATION_ID } })
      .processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" }),
    "ACTIVE_RESERVATION_EXISTS",
    409,
  );
  await rejectsCode(
    setup({ listing: makeListing({ quantityAvailable: 1 }) })
      .processMockCheckout(makeInput({ quantity: 2 }), { id: BUYER_ID, role: "CUSTOMER" }),
    "INSUFFICIENT_QUANTITY",
    409,
  );
});

test("notification failures do not fail a committed checkout", async () => {
  const s = setup({
    onNotify: async () => {
      throw new Error("Push provider down");
    },
  });
  const res = await s.processMockCheckout(makeInput(), { id: BUYER_ID, role: "CUSTOMER" });
  assert.equal(res.replayed, false);
  assert.equal(res.payment.status, "SUCCEEDED");
});

test("route handler returns 201 for new checkout, 200 for replay, and sets no-store Cache-Control", async () => {
  for (const [replayed, expectedStatus] of [[false, 201], [true, 200]]) {
    const headers = new Map();
    const routeModule = load(routeCode, {
      "@bitego/shared": shared,
      "@/lib/http": {
        route: (fn) => fn,
        parseBody: async (_req, schema) => schema.parse(makeInput()),
        ok: (data, status = 200) => ({
          status,
          data,
          headers: { set: (k, v) => headers.set(k, v) },
        }),
      },
      "@/server/modules/buyer/buyer-auth": {
        requireBuyer: async () => ({ user: { id: BUYER_ID, role: "CUSTOMER" } }),
      },
      "@/server/modules/payments/mock-checkout.service": {
        processMockCheckout: async () => ({
          payment: { id: PAYMENT_ID },
          replayed,
        }),
      },
    });

    const response = await routeModule.POST({});
    assert.equal(response.status, expectedStatus);
    assert.equal(headers.get("Cache-Control"), "private, no-store");
  }
});
