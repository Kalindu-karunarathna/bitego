import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, listingRow, listingsService } from "./listings-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const images = [
  { id: "photo-1", imageUrl: "https://photos.test/1.jpg", displayOrder: 0, isPrimary: true },
  { id: "photo-2", imageUrl: "https://photos.test/2.jpg", displayOrder: 1, isPrimary: false },
];

function removePhoto(imageId) {
  const setup = listingsService({ "foodListing.findFirst": listingRow({ images }) });
  return { ...setup, result: setup.service.removeListingImage("business-1", "listing-1", imageId) };
}

test("removing the main photo makes the next photo the main one", async () => {
  const { prisma, result } = removePhoto("photo-1");
  await result;
  assert.deepEqual(prisma.callsTo("listingImage.delete")[0].where, { id: "photo-1" });
  assert.deepEqual(prisma.callsTo("listingImage.update")[0], { where: { id: "photo-2" }, data: { isPrimary: true } });
});

test("removing another photo keeps the main photo", async () => {
  const { prisma, result } = removePhoto("photo-2");
  await result;
  assert.equal(prisma.callsTo("listingImage.update").length, 0);
});

test("the photo file is also deleted from storage", async () => {
  const { deletedFiles, result } = removePhoto("photo-2");
  await result;
  assert.deepEqual(deletedFiles, ["https://photos.test/2.jpg"]);
});

test("a photo that is not on this listing cannot be removed", async () => {
  const { prisma, deletedFiles, result } = removePhoto("photo-9");
  await assert.rejects(result, { status: 404, code: "IMAGE_NOT_FOUND" });
  assert.equal(prisma.callsTo("listingImage.delete").length, 0);
  assert.equal(deletedFiles.length, 0);
});
