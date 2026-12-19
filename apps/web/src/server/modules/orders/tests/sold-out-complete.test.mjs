import assert from "node:assert/strict";
import test from "node:test";
import { orderRow, ordersService } from "./orders-setup.mjs";

function confirmWithWaiting(waiting) {
  const { service, prisma } = ordersService({
    "reservation.findFirst": orderRow(),
    "reservation.count": waiting,
    "reservation.findUniqueOrThrow": orderRow({ status: "PICKED_UP" }),
  });
  return { prisma, result: service.confirmPickup("business-1", "user-1", "AB12CD") };
}

test("a sold-out listing is completed after the last buyer collects", async () => {
  const { prisma, result } = confirmWithWaiting(0);
  await result;
  assert.deepEqual(prisma.callsTo("foodListing.updateMany")[0], {
    where: { id: "listing-1", status: "SOLD_OUT", quantityAvailable: 0 },
    data: { status: "COMPLETED" },
  });
});

test("the listing stays open while other buyers still have to collect", async () => {
  const { prisma, result } = confirmWithWaiting(1);
  await result;
  assert.deepEqual(prisma.callsTo("reservation.count")[0].where, { listingId: "listing-1", status: "CONFIRMED" });
  assert.equal(prisma.callsTo("foodListing.updateMany").length, 0);
});
