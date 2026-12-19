import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { BASE_URL, uploadsService } from "./s3-setup.mjs";

mock.method(console, "error", () => {});

test("each upload gets a new photo name inside the shop's folder", async () => {
  const { service } = uploadsService();
  const first = await service.createListingImageUpload("business-1", "image/png");
  const second = await service.createListingImageUpload("business-1", "image/png");
  assert.match(first.key, /^listings\/business-1\/[0-9a-f-]{36}\.png$/);
  assert.notEqual(first.key, second.key);
  assert.equal(first.imageUrl, BASE_URL + first.key);
});

test("the file extension follows the photo type", async () => {
  const { service } = uploadsService();
  assert.match((await service.createListingImageUpload("business-1", "image/jpeg")).key, /\.jpg$/);
  assert.match((await service.createListingImageUpload("business-1", "image/webp")).key, /\.webp$/);
});

test("the link allows only that photo type, up to 5 MB, for 5 minutes", async () => {
  const { service, signed } = uploadsService();
  const upload = await service.createListingImageUpload("business-1", "image/png");
  const [params] = signed;
  assert.deepEqual(params.Conditions, [
    ["content-length-range", 1, 5 * 1024 * 1024],
    ["eq", "$Content-Type", "image/png"],
  ]);
  assert.equal(params.Expires, 300);
  assert.equal(upload.maxBytes, 5 * 1024 * 1024);
});

test("without the S3 settings uploads are switched off with a clear message", async () => {
  const { service, signed } = uploadsService({ configured: false });
  await assert.rejects(service.createListingImageUpload("business-1", "image/png"), {
    status: 503,
    code: "UPLOADS_NOT_CONFIGURED",
  });
  assert.equal(signed.length, 0);
});
