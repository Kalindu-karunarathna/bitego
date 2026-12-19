import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const input = {
  categoryId: "category-1",
  title: "Rice and curry",
  description: "",
  quantityTotal: 10,
  unit: "PORTION",
  originalPrice: 500.456,
  price: 199.999,
  pickupStart: at(8).toISOString(),
  pickupEnd: at(12).toISOString(),
  audience: "EVERYONE",
  imageKeys: ["listings/business-1/a.jpg", "listings/business-1/b.jpg"],
};

function setup() {
  return listingsService({
    "category.findUnique": { id: "category-1", name: "Rice", isActive: true, b2bSuitability: "SUITABLE" },
    "foodListing.create": ({ data }) => {
      const { images, ...fields } = data;
      return listingRow({ ...fields, images: images.create.map((image, i) => ({ id: `image-${i}`, ...image })) });
    },
  });
}

test("a new listing is saved with all of its food available", async () => {
  const { service, prisma } = setup();
  const listing = await service.createListing("business-1", "user-1", input);
  const { data } = prisma.callsTo("foodListing.create")[0];
  assert.equal(data.businessId, "business-1");
  assert.equal(data.quantityAvailable, 10);
  assert.equal(data.description, null);
  assert.equal(listing.status, "ACTIVE");
  assert.equal(listing.quantityAvailable, 10);
});

test("prices are rounded to cents", async () => {
  const { service, prisma } = setup();
  await service.createListing("business-1", "user-1", input);
  const { data } = prisma.callsTo("foodListing.create")[0];
  assert.equal(data.originalPrice, 500.46);
  assert.equal(data.price, 200);
});

test("the first photo becomes the main photo", async () => {
  const { service } = setup();
  const listing = await service.createListing("business-1", "user-1", input);
  assert.deepEqual(
    listing.images.map((i) => [i.imageUrl, i.isPrimary, i.displayOrder]),
    [
      ["https://photos.test/listings/business-1/a.jpg", true, 0],
      ["https://photos.test/listings/business-1/b.jpg", false, 1],
    ],
  );
});

test("creating a listing is written to the audit log", async () => {
  const { service, prisma } = setup();
  await service.createListing("business-1", "user-1", input);
  const { data } = prisma.callsTo("auditLog.create")[0];
  assert.equal(data.actorId, "user-1");
  assert.equal(data.action, "LISTING_CREATED");
});

test("a listing whose pickup has already ended is refused", async () => {
  const { service, prisma } = setup();
  await assert.rejects(
    service.createListing("business-1", "user-1", { ...input, pickupStart: at(4).toISOString(), pickupEnd: at(6).toISOString() }),
    { status: 400, code: "PICKUP_ALREADY_ENDED" },
  );
  assert.equal(prisma.callsTo("foodListing.create").length, 0);
});
