import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

function edit(current, input) {
  const { service, prisma } = listingsService({
    "foodListing.findFirst": listingRow(current),
    "foodListing.findUniqueOrThrow": () => listingRow(current),
  });
  return { prisma, result: service.updateListing("business-1", "user-1", "listing-1", input) };
}

test("the new price cannot be higher than the saved original price", async () => {
  await assert.rejects(edit({}, { price: 600 }).result, { code: "INVALID_PRICE" });
  await edit({}, { price: 450 }).result;
});

test("the pickup end must stay after the start", async () => {
  await assert.rejects(edit({}, { pickupEnd: at(7).toISOString() }).result, { code: "INVALID_PICKUP_WINDOW" });
});

test("the pickup end cannot be moved into the past", async () => {
  const input = { pickupStart: at(4).toISOString(), pickupEnd: at(5, 30).toISOString() };
  await assert.rejects(edit({}, input).result, { code: "PICKUP_ALREADY_ENDED" });
});

test("with reservations the pickup time can only be made longer", async () => {
  const reserved = { reservations: [{ status: "CONFIRMED" }] };
  await assert.rejects(edit(reserved, { pickupEnd: at(11).toISOString() }).result, { code: "PICKUP_WINDOW_LOCKED" });
  await assert.rejects(edit(reserved, { pickupStart: at(9).toISOString() }).result, { code: "PICKUP_WINDOW_LOCKED" });
  const { prisma, result } = edit(reserved, { pickupEnd: at(14).toISOString() });
  await result;
  assert.deepEqual(prisma.callsTo("foodListing.updateMany")[0].data.pickupEnd, at(14));
});

test("an ended listing can no longer be edited", async () => {
  const ended = { pickupStart: at(3), pickupEnd: at(5) };
  await assert.rejects(edit(ended, { title: "New name" }).result, { status: 409, code: "LISTING_NOT_EDITABLE" });
  await assert.rejects(edit({ status: "CANCELLED" }, { title: "New name" }).result, { code: "LISTING_NOT_EDITABLE" });
});
