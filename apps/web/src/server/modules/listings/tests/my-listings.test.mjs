import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const rows = [
  listingRow({ id: "open", reservations: [{ status: "CONFIRMED" }, { status: "CONFIRMED" }, { status: "PICKED_UP" }, { status: "CANCELLED" }] }),
  listingRow({ id: "ended", pickupStart: at(2), pickupEnd: at(5) }),
  listingRow({ id: "sold-ended", status: "SOLD_OUT", pickupStart: at(2), pickupEnd: at(6) }),
  listingRow({ id: "cancelled", status: "CANCELLED", pickupStart: at(2), pickupEnd: at(5) }),
];

function list(filter) {
  const { service, prisma } = listingsService({ "foodListing.findMany": rows });
  return { prisma, result: service.listMyListings("business-1", filter) };
}

test("only the business's own listings are loaded", async () => {
  const { prisma, result } = list("ALL");
  await result;
  assert.deepEqual(prisma.callsTo("foodListing.findMany")[0].where, { businessId: "business-1" });
});

test("listings whose pickup has ended show as expired before the background job runs", async () => {
  const listings = await list("ALL").result;
  assert.deepEqual(listings.map((l) => [l.id, l.status]), [
    ["open", "ACTIVE"],
    ["ended", "EXPIRED"],
    ["sold-ended", "EXPIRED"],
    ["cancelled", "CANCELLED"],
  ]);
});

test("the status filter uses the status shown to the seller", async () => {
  assert.deepEqual((await list("EXPIRED").result).map((l) => l.id), ["ended", "sold-ended"]);
  assert.deepEqual((await list("ACTIVE").result).map((l) => l.id), ["open"]);
});

test("each listing shows how many reservations are waiting and collected", async () => {
  const [open] = await list("ALL").result;
  assert.deepEqual(open.reservations, { active: 2, pickedUp: 1 });
});
