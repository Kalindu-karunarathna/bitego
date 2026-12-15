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
    toNumber() {
      return Number(str);
    },
  };
}

const shared = load(compile("../../../../../../packages/shared/src/reservations.ts"), { zod: { z } });
const refundModule = load(compile("./mock-refund.service.ts"));
const checkoutCode = compile("./mock-checkout.service.ts");
const reservationsCode = compile("../reservations/reservations.service.ts");
const listingsCode = compile("../listings/listings.service.ts");

const BUYER_A = "44444444-4444-4444-8444-444444444444";
const BUYER_B = "66666666-6666-4666-8666-666666666666";
const SELLER_ID = "77777777-7777-4777-8777-777777777777";
const BUSINESS_ID = "88888888-8888-4888-8888-888888888888";
const LISTING_ID = "11111111-1111-4111-8111-111111111111";
const KEY_1 = "22222222-2222-4222-8222-222222222221";
const KEY_2 = "22222222-2222-4222-8222-222222222222";
const KEY_3 = "22222222-2222-4222-8222-222222222223";

// In-memory transactional store simulating PostgreSQL uniqueness & rollback semantics.
function createStore({
  quantityAvailable = 3,
  price = "150.00",
  audience = "EVERYONE",
  failPaymentCreateOnce = false,
} = {}) {
  let seq = 0;
  let state = {
    listing: {
      id: LISTING_ID,
      businessId: BUSINESS_ID,
      title: "Evening Bakery Box",
      description: "Fresh surplus pastries",
      quantityTotal: quantityAvailable,
      quantityAvailable,
      unit: "PACK",
      originalPrice: decimal("300.00"),
      price: decimal(price),
      pickupStart: new Date(Date.now() - 10 * 60 * 1000),
      pickupEnd: new Date(Date.now() + 60 * 60 * 1000),
      pickupNote: "Side door",
      audience,
      status: "ACTIVE",
      createdAt: new Date("2026-11-13T05:00:00.000Z"),
      updatedAt: new Date("2026-11-13T05:00:00.000Z"),
      business: {
        id: BUSINESS_ID,
        ownerId: SELLER_ID,
        name: "Sun Bakery",
        addressLine: "12 Main St",
        city: "Colombo",
        district: "Colombo",
        contactNo: "0112223334",
        status: "ACTIVE",
      },
      category: {
        id: "cat-1",
        name: "Bakery",
        b2bSuitability: "SUITABLE",
        isActive: true,
      },
      images: [],
    },
    reservations: [],
    mockPayments: [],
    auditLogs: [],
  };

  const notifications = [];
  let shouldFailPaymentCreate = failPaymentCreateOnce;

  const cloneState = (s) => ({
    listing: { ...s.listing },
    reservations: s.reservations.map((r) => ({ ...r })),
    mockPayments: s.mockPayments.map((p) => ({ ...p })),
    auditLogs: s.auditLogs.map((a) => ({ ...a })),
  });

  const makeApi = (db) => ({
    foodListing: {
      findUnique: async ({ where }) => (where.id === db.listing.id ? { ...db.listing } : null),
      findFirst: async ({ where }) =>
        where.id === db.listing.id && (!where.businessId || where.businessId === db.listing.businessId)
          ? {
              ...db.listing,
              reservations: db.reservations.map((r) => ({ status: r.status })),
            }
          : null,
      findUniqueOrThrow: async ({ where }) => {
        assert.equal(where.id, db.listing.id);
        return {
          ...db.listing,
          reservations: db.reservations.map((r) => ({ status: r.status })),
        };
      },
      updateMany: async ({ where, data }) => {
        if (where.id !== db.listing.id) return { count: 0 };
        if (where.businessId && where.businessId !== db.listing.businessId) return { count: 0 };
        if (typeof where.status === "string" && db.listing.status !== where.status) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(db.listing.status)) return { count: 0 };
        if (where.pickupEnd?.gt && !(db.listing.pickupEnd > where.pickupEnd.gt)) return { count: 0 };
        if (
          where.quantityAvailable?.gte !== undefined &&
          db.listing.quantityAvailable < where.quantityAvailable.gte
        ) {
          return { count: 0 };
        }
        if (data.quantityAvailable?.decrement !== undefined) {
          db.listing.quantityAvailable -= data.quantityAvailable.decrement;
        }
        if (data.status !== undefined) {
          db.listing.status = data.status;
        }
        return { count: 1 };
      },
      update: async ({ where, data }) => {
        assert.equal(where.id, db.listing.id);
        if (data.quantityAvailable?.increment !== undefined) {
          db.listing.quantityAvailable += data.quantityAvailable.increment;
        }
        if (data.status !== undefined) {
          db.listing.status = data.status;
        }
        return { ...db.listing };
      },
    },
    business: {
      findUnique: async () => ({ status: "ACTIVE" }),
    },
    reservation: {
      findFirst: async ({ where }) =>
        db.reservations.find(
          (r) =>
            r.listingId === where.listingId &&
            r.buyerId === where.buyerId &&
            r.status === where.status,
        ) ?? null,
      findUnique: async ({ where }) => {
        const found = db.reservations.find((r) => r.id === where.id);
        return found ? { ...found, listing: db.listing } : null;
      },
      findUniqueOrThrow: async ({ where }) => {
        const found = db.reservations.find((r) => r.id === where.id);
        assert.ok(found);
        const mockPayment = db.mockPayments.find((p) => p.reservationId === found.id) ?? null;
        return { ...found, mockPayment };
      },
      findMany: async ({ where }) =>
        db.reservations
          .filter(
            (r) =>
              (where.buyerId === undefined || r.buyerId === where.buyerId) &&
              (where.listingId === undefined || r.listingId === where.listingId) &&
              (where.status === undefined || r.status === where.status),
          )
          .map((r) => ({
            ...r,
            listing: db.listing,
            mockPayment: db.mockPayments.find((p) => p.reservationId === r.id) ?? null,
          })),
      create: async ({ data }) => {
        const duplicateActive = db.reservations.find(
          (r) =>
            r.listingId === data.listingId &&
            r.buyerId === data.buyerId &&
            r.status === "CONFIRMED",
        );
        if (duplicateActive) {
          throw { code: "P2002", meta: { target: ["reservations_one_active_per_buyer_listing"] } };
        }
        const row = {
          id: `55555555-5555-4555-8555-55555555550${++seq}`,
          status: "CONFIRMED",
          pickedUpAt: null,
          cancelledAt: null,
          cancelReason: null,
          createdAt: new Date("2026-11-13T06:00:00.000Z"),
          updatedAt: new Date("2026-11-13T06:00:00.000Z"),
          ...data,
        };
        db.reservations.push(row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const r of db.reservations) {
          const matchId =
            where.id === undefined
              ? true
              : typeof where.id === "string"
                ? r.id === where.id
                : Array.isArray(where.id?.in) && where.id.in.includes(r.id);
          const matchBuyer = where.buyerId === undefined || r.buyerId === where.buyerId;
          const matchStatus = where.status === undefined || r.status === where.status;
          if (matchId && matchBuyer && matchStatus) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      },
    },
    mockPayment: {
      findUnique: async ({ where }) => {
        const key = where.buyerId_idempotencyKey;
        const found = db.mockPayments.find(
          (p) => p.buyerId === key.buyerId && p.idempotencyKey === key.idempotencyKey,
        );
        return found ? { ...found } : null;
      },
      findMany: async ({ where }) =>
        db.mockPayments
          .filter(
            (p) =>
              where.reservationId.in.includes(p.reservationId) && p.status === where.status,
          )
          .map((p) => ({ reservationId: p.reservationId })),
      create: async ({ data }) => {
        if (shouldFailPaymentCreate) {
          shouldFailPaymentCreate = false;
          throw new Error("Simulated DB failure on mockPayment.create");
        }
        const dup = db.mockPayments.find(
          (p) => p.buyerId === data.buyerId && p.idempotencyKey === data.idempotencyKey,
        );
        if (dup) {
          throw { code: "P2002", meta: { target: ["mock_payments_buyer_id_idempotency_key_key"] } };
        }
        const now = new Date("2026-11-13T06:00:00.000Z");
        const row = {
          id: `33333333-3333-4333-8333-33333333330${++seq}`,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        db.mockPayments.push(row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const p of db.mockPayments) {
          if (
            where.reservationId.in.includes(p.reservationId) &&
            p.status === where.status
          ) {
            p.status = data.status;
            p.updatedAt = new Date("2026-11-13T06:10:00.000Z");
            count++;
          }
        }
        return { count };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        db.auditLogs.push(data);
        return data;
      },
    },
  });

  let txQueue = Promise.resolve();
  const prisma = {
    ...makeApi(state),
    $transaction: async (fn) => {
      // Serialize writes to the same listing row to model PostgreSQL row locks.
      const run = txQueue.then(async () => {
        const snapshot = cloneState(state);
        const result = await fn(makeApi(snapshot));
        state = snapshot;
        Object.assign(prisma, makeApi(state));
        return result;
      });
      txQueue = run.catch(() => {});
      return run;
    },
  };

  let codeSeq = 100;
  const commonImports = {
    "node:crypto": { randomInt: () => ++codeSeq },
    "@bitego/shared": { ...shared, MAX_LISTING_IMAGES: 5 },
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": {
      notify: async (n) => {
        notifications.push(n);
      },
    },
    "@/server/modules/payments/mock-refund.service": refundModule,
    "@/server/modules/matching/matching": { onListingCreated: async () => {} },
    "@/server/modules/uploads/uploads.service": {
      deleteListingImageFile: async () => {},
      listingImageUrl: () => "https://example.com/img.jpg",
    },
  };

  const checkout = load(checkoutCode, commonImports);
  const reservations = load(reservationsCode, commonImports);
  const listings = load(listingsCode, commonImports);

  return {
    checkout,
    reservations,
    listings,
    notifications,
    getState: () => state,
  };
}

test("full customer flow: checkout -> replay -> history -> buyer cancel -> refund -> post-refund replay", async () => {
  const env = createStore({ quantityAvailable: 3, price: "150.00" });

  // 1. Checkout succeeds
  const first = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(first.replayed, false);
  assert.equal(first.payment.status, "SUCCEEDED");
  assert.equal(first.payment.amount, "300.00");
  assert.equal(env.getState().listing.quantityAvailable, 1);
  assert.equal(env.notifications.length, 2);

  // 2. Idempotent retry returns replayed: true without double-charging or notifying
  const replay = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(replay.replayed, true);
  assert.equal(replay.payment.id, first.payment.id);
  assert.equal(env.getState().listing.quantityAvailable, 1);
  assert.equal(env.notifications.length, 2);

  // 3. History exposes Paid demo summary
  const historyBefore = await env.reservations.listBuyerReservations(BUYER_A);
  assert.equal(historyBefore.length, 1);
  assert.equal(historyBefore[0].mockPayment.status, "SUCCEEDED");
  assert.equal(historyBefore[0].mockPayment.amount, "300.00");

  // 4. Buyer cancels -> stock restored, payment refunded, buyer notified of refund
  const cancelled = await env.reservations.cancelReservation(first.payment.reservationId, BUYER_A);
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal(cancelled.mockPayment.status, "REFUNDED");
  assert.equal(env.getState().listing.quantityAvailable, 3);
  assert.equal(env.notifications.length, 4);
  assert.ok(env.notifications[2].message.includes("demo payment has been refunded"));

  // 5. Replaying original checkout key after refund returns persisted REFUNDED record
  const replayAfterRefund = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(replayAfterRefund.replayed, true);
  assert.equal(replayAfterRefund.payment.status, "REFUNDED");
  assert.equal(env.getState().listing.quantityAvailable, 3);
});

test("full B2B flow: business buyer checkout -> seller cancels listing -> automatic demo refund + notification", async () => {
  const env = createStore({ quantityAvailable: 2, price: "200.00", audience: "BUSINESSES_ONLY" });

  const paid = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
    { id: BUYER_A, role: "BUSINESS" },
  );
  assert.equal(paid.payment.status, "SUCCEEDED");
  assert.equal(env.getState().listing.status, "SOLD_OUT");

  await env.listings.cancelListing(BUSINESS_ID, SELLER_ID, LISTING_ID, { reason: "Kitchen closed early" });

  const history = await env.reservations.listBuyerReservations(BUYER_A);
  assert.equal(history[0].status, "CANCELLED");
  assert.equal(history[0].mockPayment.status, "REFUNDED");
  assert.equal(env.getState().auditLogs[0].metadata.paymentsRefunded, 1);

  const cancelNotice = env.notifications.find(
    (n) => n.userId === BUYER_A && n.type === "RESERVATION_CANCELLED",
  );
  assert.ok(cancelNotice);
  assert.ok(cancelNotice.message.includes("demo payment has been refunded"));
});

test("failure recovery: FAILURE and CANCEL leave stock untouched so subsequent SUCCESS succeeds", async () => {
  const env = createStore({ quantityAvailable: 2, price: "100.00" });

  const failAttempt = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "FAILURE" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(failAttempt.payment.status, "FAILED");
  assert.equal(failAttempt.payment.reservationId, null);
  assert.equal(env.getState().listing.quantityAvailable, 2);

  const cancelAttempt = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_2, simulation: "CANCEL" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(cancelAttempt.payment.status, "CANCELLED");
  assert.equal(env.getState().listing.quantityAvailable, 2);
  assert.equal(env.notifications.length, 0);

  const successAttempt = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_3, simulation: "SUCCESS" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(successAttempt.payment.status, "SUCCEEDED");
  assert.equal(env.getState().listing.quantityAvailable, 0);
  assert.equal(env.getState().listing.status, "SOLD_OUT");
  assert.equal(env.getState().mockPayments.length, 3);
  assert.equal(env.notifications.length, 2);
});

test("concurrency: two buyers racing for last portion allow only one winner", async () => {
  const env = createStore({ quantityAvailable: 1, price: "100.00" });

  const results = await Promise.allSettled([
    env.checkout.processMockCheckout(
      { listingId: LISTING_ID, quantity: 1, idempotencyKey: KEY_1, simulation: "SUCCESS" },
      { id: BUYER_A, role: "CUSTOMER" },
    ),
    env.checkout.processMockCheckout(
      { listingId: LISTING_ID, quantity: 1, idempotencyKey: KEY_2, simulation: "SUCCESS" },
      { id: BUYER_B, role: "CUSTOMER" },
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(["LISTING_UNAVAILABLE", "INSUFFICIENT_QUANTITY"].includes(rejected[0].reason.code));
  assert.equal(env.getState().reservations.length, 1);
  assert.equal(env.getState().mockPayments.length, 1);
  assert.equal(env.getState().listing.quantityAvailable, 0);
});

test("transaction rollback: DB failure on mockPayment.create leaves stock, reservations, and notifications clean", async () => {
  const env = createStore({ quantityAvailable: 2, price: "100.00", failPaymentCreateOnce: true });

  await assert.rejects(
    env.checkout.processMockCheckout(
      { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
      { id: BUYER_A, role: "CUSTOMER" },
    ),
    /Simulated DB failure/,
  );

  // Stock and reservations were rolled back completely; zero notifications sent.
  assert.equal(env.getState().listing.quantityAvailable, 2);
  assert.equal(env.getState().listing.status, "ACTIVE");
  assert.equal(env.getState().reservations.length, 0);
  assert.equal(env.getState().mockPayments.length, 0);
  assert.equal(env.notifications.length, 0);

  // Retrying with the exact same idempotencyKey now succeeds cleanly.
  const retry = await env.checkout.processMockCheckout(
    { listingId: LISTING_ID, quantity: 2, idempotencyKey: KEY_1, simulation: "SUCCESS" },
    { id: BUYER_A, role: "CUSTOMER" },
  );
  assert.equal(retry.replayed, false);
  assert.equal(retry.payment.status, "SUCCEEDED");
  assert.equal(env.getState().listing.quantityAvailable, 0);
});
