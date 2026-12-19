import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, at, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const photo = (id, displayOrder, isPrimary = false) => ({ id, imageUrl: `https://photos.test/${id}.jpg`, displayOrder, isPrimary });

function addPhoto(listing) {
  const { service, prisma } = listingsService({ "foodListing.findFirst": listingRow(listing) });
  return { prisma, result: service.addListingImage("business-1", "listing-1", "listings/business-1/new.jpg") };
}

test("the first photo of a listing becomes the main photo", async () => {
  const { prisma, result } = addPhoto({ images: [] });
  await result;
  assert.deepEqual(prisma.callsTo("listingImage.create")[0].data, {
    listingId: "listing-1",
    imageUrl: "https://photos.test/listings/business-1/new.jpg",
    displayOrder: 0,
    isPrimary: true,
  });
});

test("a new photo goes after the last one", async () => {
  const { prisma, result } = addPhoto({ images: [photo("a", 0, true), photo("b", 3)] });
  await result;
  const { data } = prisma.callsTo("listingImage.create")[0];
  assert.equal(data.displayOrder, 4);
  assert.equal(data.isPrimary, false);
});

test("a listing can have at most 5 photos", async () => {
  const images = [0, 1, 2, 3, 4].map((i) => photo(`p${i}`, i, i === 0));
  const { prisma, result } = addPhoto({ images });
  await assert.rejects(result, { code: "TOO_MANY_IMAGES" });
  assert.equal(prisma.callsTo("listingImage.create").length, 0);
});

test("photos cannot be added to an ended listing", async () => {
  await assert.rejects(addPhoto({ pickupStart: at(2), pickupEnd: at(4) }).result, { code: "LISTING_NOT_EDITABLE" });
});
