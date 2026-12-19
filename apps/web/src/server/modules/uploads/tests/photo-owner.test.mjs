import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { BASE_URL, uploadsService } from "./s3-setup.mjs";

mock.method(console, "error", () => {});

test("a shop can use photos from its own folder", () => {
  const { service } = uploadsService();
  assert.equal(service.listingImageUrl("business-1", "listings/business-1/a.jpg"), BASE_URL + "listings/business-1/a.jpg");
});

test("a shop cannot use another shop's photo", () => {
  const { service } = uploadsService();
  for (const key of ["listings/business-2/a.jpg", "listings/business-10/a.jpg", "a.jpg"]) {
    assert.throws(() => service.listingImageUrl("business-1", key), { status: 400, code: "INVALID_IMAGE" }, key);
  }
});

test("removing a photo deletes only files in our own bucket", async () => {
  const { service, sent } = uploadsService();
  await service.deleteListingImageFile("https://example.com/other.jpg");
  assert.equal(sent.length, 0);
  await service.deleteListingImageFile(BASE_URL + "listings/business-1/a.jpg");
  assert.deepEqual(sent[0].input, { Bucket: "bitego-test", Key: "listings/business-1/a.jpg" });
});

test("a failed file delete never stops the photo being removed", async () => {
  const { service } = uploadsService({ failSend: true });
  await service.deleteListingImageFile(BASE_URL + "listings/business-1/a.jpg");
});
