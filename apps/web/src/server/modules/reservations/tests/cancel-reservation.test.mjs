import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const NOW = Date.UTC(2026, 11, 17, 6, 0);
mock.timers.enable({ apis: ["Date"], now: NOW });
mock.method(console, "error", () => {});

const booking = (changes = {}) => ({
  id: "reservation-1",
  buyerId: "buyer-1",
  listingId: "listing-1",
  quantity: 2,
  status: "CONFIRMED",
  listing: { pickupEnd: new Date(NOW + 3600000), business: { ownerId: "seller-1" } },
  ...changes,
});

function cancel(row, reason, answers = {}) {
  const notified = [];
  const prisma = fakePrisma({
    "reservation.findUnique": row,
    "reservation.findUniqueOrThrow": { ...row, status: "CANCELLED" },
    ...answers,
  });
  const service = loadModule(new URL("../reservations.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": { notify: async (n) => void notified.push(n) },
  });
  return { prisma, notified, result: service.cancelReservation("reservation-1", "buyer-1", reason) };
}

test("a buyer can cancel and the food goes back on sale", async () => {
  const { prisma, result } = cancel(booking(), "  Plans changed  ");
  assert.equal((await result).status, "CANCELLED");
  const update = prisma.callsTo("reservation.updateMany")[0];
  assert.deepEqual(update.where, { id: "reservation-1", buyerId: "buyer-1", status: "CONFIRMED" });
  assert.equal(update.data.cancelReason, "Plans changed");
  assert.deepEqual(prisma.callsTo("foodListing.update")[0].data, { quantityAvailable: { increment: 2 } });
});

test("a sold-out listing opens again if its pickup has not ended", async () => {
  const { prisma, result } = cancel(booking());
  await result;
  assert.deepEqual(prisma.callsTo("foodListing.updateMany")[0], {
    where: { id: "listing-1", status: "SOLD_OUT", pickupEnd: { gt: new Date(NOW) } },
    data: { status: "ACTIVE" },
  });
});

test("the buyer and the seller are both told", async () => {
  const { notified, result } = cancel(booking());
  await result;
  assert.deepEqual(notified.map((n) => n.userId).sort(), ["buyer-1", "seller-1"]);
});

test("a buyer cannot cancel someone else's reservation", async () => {
  await assert.rejects(cancel(booking({ buyerId: "buyer-9" })).result, { status: 404, code: "RESERVATION_NOT_FOUND" });
  await assert.rejects(cancel(null).result, { code: "RESERVATION_NOT_FOUND" });
});

test("only open reservations can be cancelled, before the pickup ends", async () => {
  await assert.rejects(cancel(booking({ status: "PICKED_UP" })).result, { code: "RESERVATION_NOT_CANCELLABLE" });
  const ended = booking({ listing: { pickupEnd: new Date(NOW), business: { ownerId: "seller-1" } } });
  await assert.rejects(cancel(ended).result, { code: "PICKUP_WINDOW_ENDED" });
});

test("a reservation that changed at the same moment is not cancelled twice", async () => {
  const { prisma, result } = cancel(booking(), undefined, { "reservation.updateMany": { count: 0 } });
  await assert.rejects(result, { code: "RESERVATION_ALREADY_UPDATED" });
  assert.equal(prisma.callsTo("foodListing.update").length, 0);
});
