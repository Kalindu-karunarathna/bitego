import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

// 12:00 noon in Sri Lanka on 17 December. "Today" started at 18:30 UTC on 16 December.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-17T06:30:00Z") });

const row = (title, quantity, totalPrice, status, createdAt, pickedUpAt = null) => ({
  listing: { title },
  quantity,
  totalPrice,
  status,
  createdAt: new Date(createdAt),
  pickedUpAt: pickedUpAt && new Date(pickedUpAt),
});

const reservations = [
  row("Rice", 2, 300, "PICKED_UP", "2026-12-17T01:00:00Z", "2026-12-17T03:00:00Z"),
  row("Rice", 3, 450, "CONFIRMED", "2026-12-17T02:00:00Z"),
  row("Rice", 1, 150, "CANCELLED", "2026-12-17T02:30:00Z"),
  row("Bread", 4, 400, "PICKED_UP", "2026-12-16T12:00:00Z", "2026-12-17T04:00:00Z"),
  row("Cake", 7, 100, "PICKED_UP", "2026-12-16T09:00:00Z", "2026-12-16T10:00:00Z"),
];

async function activity(period = "TODAY") {
  const prisma = fakePrisma({
    "reservation.findMany": reservations,
    "foodListing.count": ({ where }) => (where.createdAt.lt ? 2 : 5),
  });
  const service = loadModule(new URL("../activity.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { prisma, result: await service.getActivity("business-1", period) };
}

test("portions are counted by reserved, collected, waiting and cancelled", async () => {
  const { result } = await activity();
  assert.equal(result.portionsReserved, 5);
  assert.equal(result.portionsCollected, 6);
  assert.equal(result.portionsAwaiting, 3);
  assert.equal(result.portionsCancelled, 1);
});

test("revenue counts only food that was collected", async () => {
  const { result } = await activity();
  assert.equal(result.revenue, 700);
});

test("today is compared with the same length of time before it", async () => {
  const { result } = await activity();
  assert.equal(result.listingsCreated, 5);
  assert.equal(result.previousListingsCreated, 2);
  assert.equal(result.previousPortionsCollected, 7);
  assert.equal(result.previousRevenue, 100);
});

test("the completion rate is the share of reserved food that was collected", async () => {
  const { result } = await activity();
  assert.equal(result.completionRate, 40);
});

test("the best-selling listings are sorted by revenue", async () => {
  const { result } = await activity();
  assert.deepEqual(result.revenueByListing, [
    { title: "Bread", portions: 4, revenue: 400 },
    { title: "Rice", portions: 2, revenue: 300 },
  ]);
});

test("there is no completion rate when nothing was reserved", async () => {
  const prisma = fakePrisma({ "reservation.findMany": [] });
  const service = loadModule(new URL("../activity.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  const result = await service.getActivity("business-1", "TODAY");
  assert.equal(result.completionRate, null);
  assert.equal(result.revenue, 0);
});
