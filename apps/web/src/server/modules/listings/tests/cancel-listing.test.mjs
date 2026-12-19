import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });
mock.method(console, "error", () => {});

const reservations = [
  { id: "reservation-1", buyerId: "buyer-1", quantity: 2 },
  { id: "reservation-2", buyerId: "buyer-2", quantity: 1 },
];

function cancel(input, { changed = { count: 1 }, notify } = {}) {
  const setup = listingsService(
    {
      "foodListing.findFirst": listingRow({ quantityAvailable: 7 }),
      "foodListing.updateMany": changed,
      "reservation.findMany": reservations,
      "foodListing.findUniqueOrThrow": listingRow({ status: "CANCELLED" }),
    },
    { notify },
  );
  return { ...setup, result: setup.service.cancelListing("business-1", "user-1", "listing-1", input) };
}

test("cancelling a listing cancels its reservations and returns the food", async () => {
  const { prisma, result } = cancel({ reason: "Shop closing early" });
  assert.equal((await result).status, "CANCELLED");
  const cancelled = prisma.callsTo("reservation.updateMany")[0];
  assert.deepEqual(cancelled.where.id.in, ["reservation-1", "reservation-2"]);
  assert.equal(cancelled.data.cancelReason, "Shop closing early");
  assert.deepEqual(prisma.callsTo("foodListing.update")[0].data.quantityAvailable, { increment: 3 });
});

test("every buyer is told, with the seller's reason", async () => {
  const { notified, result } = cancel({ reason: "Shop closing early" });
  await result;
  assert.deepEqual(notified.map((n) => n.userId), ["buyer-1", "buyer-2"]);
  assert.equal(notified[0].message, "The seller cancelled Rice and curry. Shop closing early");
});

test("without a reason the message is still clean", async () => {
  const { notified, result } = cancel({});
  await result;
  assert.equal(notified[0].message, "The seller cancelled Rice and curry.");
});

test("a failed notification does not undo the cancellation", async () => {
  const { result } = cancel({}, {
    notify: async () => {
      throw new Error("push is down");
    },
  });
  assert.equal((await result).status, "CANCELLED");
});

test("a listing that changed state cannot be cancelled twice", async () => {
  const { prisma, result } = cancel({}, { changed: { count: 0 } });
  await assert.rejects(result, { code: "LISTING_NOT_EDITABLE" });
  assert.equal(prisma.callsTo("reservation.updateMany").length, 0);
});
