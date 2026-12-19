import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const log = (id) => ({ id, action: "USER_BLOCKED", entityType: "User", entityId: "u1", metadata: null, createdAt: new Date("2026-12-17T00:00:00Z"), actor: null });

test("the audit log is paged, and lists every action for the filter", async () => {
  const prisma = fakePrisma({ "auditLog.findMany": [log("a"), log("b"), log("c")], "auditLog.groupBy": [{ action: "USER_BLOCKED" }, { action: "LISTING_CREATED" }] });
  const service = loadModule(new URL("../auditlog.service.ts", import.meta.url), { "@/lib/prisma": { prisma } });
  const page = await service.listAuditLogs({ action: "USER_BLOCKED", cursor: "z", limit: 2 });
  assert.deepEqual(page.items.map((i) => i.id), ["a", "b"]);
  assert.equal(page.nextCursor, "b");
  assert.deepEqual(page.actions, ["USER_BLOCKED", "LISTING_CREATED"]);
  const query = prisma.callsTo("auditLog.findMany")[0];
  assert.deepEqual(query.where, { action: "USER_BLOCKED" });
  assert.deepEqual([query.cursor, query.skip, query.take], [{ id: "z" }, 1, 3]);
});

test("the reservations overview counts every status and can be searched", async () => {
  const row = { id: "r1", status: "CONFIRMED", quantity: 2, totalPrice: "400.00", pickupCode: "123456", createdAt: new Date(), pickedUpAt: null, cancelledAt: null, cancelReason: null, buyer: {}, listing: {} };
  const prisma = fakePrisma({
    "reservation.findMany": [row],
    "reservation.groupBy": [{ status: "CONFIRMED", _count: { _all: 3 } }, { status: "PICKED_UP", _count: { _all: 5 } }],
  });
  const service = loadModule(new URL("../reservations.service.ts", import.meta.url), { "@/lib/prisma": { prisma } });
  const page = await service.listReservations({ status: "ALL", search: "  1234 ", limit: 20 });
  assert.deepEqual(page.counts, { ALL: 8, CONFIRMED: 3, PICKED_UP: 5, CANCELLED: 0, EXPIRED: 0 });
  assert.equal(page.items[0].totalPrice, 400);
  assert.equal(page.nextCursor, null);
  assert.deepEqual(prisma.callsTo("reservation.findMany")[0].where.OR[0], { pickupCode: { contains: "1234", mode: "insensitive" } });
});

test("analytics show totals and every day in Sri Lanka time", async () => {
  // 01:30 on 18 December in Sri Lanka.
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-17T20:00:00Z") });
  const groups = {
    user: [{ role: "CUSTOMER", _count: { _all: 10 } }, { role: "BUSINESS", _count: { _all: 4 } }],
    business: [{ status: "ACTIVE", _count: { _all: 3 } }, { status: "PENDING", _count: { _all: 1 } }],
    foodListing: [{ status: "ACTIVE", _count: { _all: 6 } }],
    reservation: [{ status: "PICKED_UP", _count: { _all: 7 } }, { status: "CANCELLED", _count: { _all: 2 } }],
  };
  const base = fakePrisma({
    "user.groupBy": groups.user,
    "business.groupBy": groups.business,
    "foodListing.groupBy": groups.foodListing,
    "reservation.groupBy": groups.reservation,
    "reservation.aggregate": { _sum: { quantity: 15, totalPrice: "2500.50" }, _count: { _all: 7 } },
  });
  const raw = [];
  const queryRaw = async (sql) => {
    raw.push(sql);
    return sql.text.includes("LIMIT 5")
      ? [{ id: "shop-1", name: "Green Leaf", city: "Kandy", items: 15, pickups: 7 }]
      : [{ day: "2026-12-18", reserved: 4, picked_up: 3 }];
  };
  const prisma = new Proxy(base, { get: (target, prop) => (prop === "$queryRaw" ? queryRaw : target[prop]) });
  const sql = (strings, ...values) => ({ text: strings.join("?"), values });
  const service = loadModule(new URL("../analytics.service.ts", import.meta.url), {
    "@/lib/prisma": { prisma },
    "@/generated/prisma/client": { Prisma: { sql } },
  });
  const result = await service.getAnalytics(7);
  assert.deepEqual(result.users, { customers: 10, businesses: 4, admins: 0 });
  assert.equal(result.reservations.total, 9);
  assert.deepEqual(result.impact, { itemsRescued: 15, completedPickups: 7, revenueRecovered: 2500.5 });
  assert.deepEqual(result.daily.map((d) => d.date), ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(result.daily.at(-1), { date: "2026-12-18", reserved: 4, pickedUp: 3 });
  assert.deepEqual(result.daily[0], { date: "2026-12-12", reserved: 0, pickedUp: 0 });
  assert.equal(result.topBusinesses[0].itemsRescued, 15);
  assert.equal(raw[0].values[0].toISOString(), "2026-12-11T18:30:00.000Z");
  mock.timers.reset();
});
