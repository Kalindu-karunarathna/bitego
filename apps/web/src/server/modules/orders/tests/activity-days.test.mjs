import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

// 12:00 noon in Sri Lanka on 17 December 2026.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-17T06:30:00Z") });

const collected = (quantity, pickedUpAt) => ({
  listing: { title: "Rice" },
  quantity,
  totalPrice: 100,
  status: "PICKED_UP",
  createdAt: new Date("2026-12-10T00:00:00Z"),
  pickedUpAt: new Date(pickedUpAt),
});

async function activity(period, reservations = []) {
  const prisma = fakePrisma({ "reservation.findMany": reservations });
  const service = loadModule(new URL("../activity.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  const result = await service.getActivity("business-1", period);
  const firstCount = prisma.callsTo("foodListing.count")[0];
  return { result, periodStart: firstCount.where.createdAt.gte.toISOString() };
}

test("the chart shows the last 7 days, ending today", async () => {
  const { result } = await activity("TODAY");
  assert.deepEqual(result.last7Days.map((d) => d.date), [
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17",
  ]);
});

test("pickups are placed on the day they happened in Sri Lanka time", async () => {
  // 00:30 on 17 December in Sri Lanka is still 16 December in UTC.
  const { result } = await activity("TODAY", [collected(3, "2026-12-16T19:00:00Z"), collected(2, "2026-12-16T18:00:00Z")]);
  const day = (date) => result.last7Days.find((d) => d.date === date).collected;
  assert.equal(day("2026-12-17"), 3);
  assert.equal(day("2026-12-16"), 2);
});

test("each period starts at midnight in Sri Lanka", async () => {
  assert.equal((await activity("TODAY")).periodStart, "2026-12-16T18:30:00.000Z");
  assert.equal((await activity("WEEK")).periodStart, "2026-12-10T18:30:00.000Z");
  assert.equal((await activity("MONTH")).periodStart, "2026-11-30T18:30:00.000Z");
});
