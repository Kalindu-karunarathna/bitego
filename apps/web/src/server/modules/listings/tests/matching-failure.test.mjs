import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });
mock.method(console, "error", () => {});

const input = {
  categoryId: "category-1",
  title: "Rice and curry",
  quantityTotal: 10,
  unit: "PORTION",
  originalPrice: 500,
  price: 200,
  pickupStart: at(8).toISOString(),
  pickupEnd: at(12).toISOString(),
  audience: "EVERYONE",
};
const answers = {
  "category.findUnique": { name: "Rice", isActive: true, b2bSuitability: "SUITABLE" },
  "foodListing.create": ({ data }) => listingRow({ ...data, images: [] }),
};

test("nearby buyers are matched after the listing is saved", async () => {
  const matched = [];
  const { service } = listingsService(answers, { onListingCreated: async (id) => void matched.push(id) });
  await service.createListing("business-1", "user-1", input);
  assert.deepEqual(matched, ["listing-1"]);
});

test("the listing stays posted when matching fails", async () => {
  const { service } = listingsService(answers, {
    onListingCreated: async () => {
      throw new Error("matching is down");
    },
  });
  const listing = await service.createListing("business-1", "user-1", input);
  assert.equal(listing.id, "listing-1");
  assert.equal(listing.status, "ACTIVE");
});
