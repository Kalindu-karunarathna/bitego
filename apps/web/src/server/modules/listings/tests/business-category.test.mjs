import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const input = {
  categoryId: "category-1",
  title: "Bread",
  quantityTotal: 5,
  unit: "PIECE",
  originalPrice: 100,
  price: 50,
  pickupStart: at(8).toISOString(),
  pickupEnd: at(12).toISOString(),
  audience: "BUSINESSES_ONLY",
};

function createWith(category) {
  const { service, prisma } = listingsService({
    "category.findUnique": category,
    "foodListing.create": ({ data }) => listingRow({ ...data, images: [] }),
  });
  return { prisma, result: service.createListing("business-1", "user-1", input) };
}

test("business-only listings need a category that is suitable for businesses", async () => {
  for (const b2bSuitability of ["RESTRICTED", "UNSUITABLE"]) {
    const { result } = createWith({ name: "Cooked rice", isActive: true, b2bSuitability });
    await assert.rejects(result, { code: "CATEGORY_NOT_B2B_SUITABLE", message: /Cooked rice cannot be sold only to businesses/ });
  }
});

test("a suitable category can be sold only to businesses", async () => {
  const { result } = createWith({ name: "Bread", isActive: true, b2bSuitability: "SUITABLE" });
  assert.equal((await result).audience, "BUSINESSES_ONLY");
});

test("a hidden or missing category cannot be used", async () => {
  await assert.rejects(createWith({ name: "Old", isActive: false, b2bSuitability: "SUITABLE" }).result, {
    code: "CATEGORY_NOT_AVAILABLE",
  });
  await assert.rejects(createWith(null).result, { code: "CATEGORY_NOT_AVAILABLE" });
});

test("changing an old listing to businesses only checks its category again", async () => {
  const { service } = listingsService({
    "foodListing.findFirst": listingRow(),
    "category.findUnique": { name: "Cooked rice", isActive: false, b2bSuitability: "RESTRICTED" },
  });
  await assert.rejects(service.updateListing("business-1", "user-1", "listing-1", { audience: "BUSINESSES_ONLY" }), {
    code: "CATEGORY_NOT_B2B_SUITABLE",
  });
});
