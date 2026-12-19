import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

// 10 portions, 4 of them already reserved.
const current = listingRow({ quantityTotal: 10, quantityAvailable: 6 });

function editQuantity(quantityTotal, changed = { count: 1 }) {
  const { service, prisma } = listingsService({
    "foodListing.findFirst": current,
    "foodListing.updateMany": changed,
    "foodListing.findUniqueOrThrow": current,
  });
  const result = service.updateListing("business-1", "user-1", "listing-1", { quantityTotal });
  return { prisma, result, saved: () => prisma.callsTo("foodListing.updateMany")[0] };
}

test("the quantity cannot go below what buyers have reserved", async () => {
  await assert.rejects(editQuantity(3).result, { code: "QUANTITY_BELOW_RESERVED", details: { reserved: 4 } });
});

test("lowering the quantity to what is reserved makes the listing sold out", async () => {
  const edit = editQuantity(4);
  await edit.result;
  assert.equal(edit.saved().data.quantityAvailable, 0);
  assert.equal(edit.saved().data.status, "SOLD_OUT");
});

test("raising the quantity adds to what is still available", async () => {
  const edit = editQuantity(15);
  await edit.result;
  assert.equal(edit.saved().data.quantityAvailable, 11);
  assert.equal(edit.saved().data.status, "ACTIVE");
});

test("the save only works if nobody reserved in the meantime", async () => {
  const edit = editQuantity(15, { count: 0 });
  await assert.rejects(edit.result, { code: "LISTING_CHANGED" });
  assert.equal(edit.saved().where.quantityAvailable, 6);
  assert.equal(edit.prisma.callsTo("auditLog.create").length, 0);
});
