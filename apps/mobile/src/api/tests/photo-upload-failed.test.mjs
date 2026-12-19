import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiRequestError, sellerApi, uploadLink } from "./seller-api-setup.mjs";

test.afterEach(() => mock.restoreAll());
const photo = { uri: "file:///photo.png", mimeType: "image/png" };

test("a photo refused by S3 shows that it may be too large", async () => {
  mock.method(globalThis, "fetch", async () => ({ ok: false, status: 400 }));
  const { api } = sellerApi({ answer: uploadLink });
  await assert.rejects(api.uploadListingPhoto(photo), {
    status: 400,
    code: "UPLOAD_FAILED",
    message: "The photo could not be uploaded. It may be larger than 5 MB.",
  });
});

test("no connection shows a message to check the connection", async () => {
  mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Network request failed");
  });
  const { api } = sellerApi({ answer: uploadLink });
  await assert.rejects(api.uploadListingPhoto(photo), {
    status: 0,
    code: "UPLOAD_FAILED",
    message: "The photo could not be uploaded. Check your connection and try again.",
  });
});

test("if our server gives no link, nothing is sent to S3", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => ({ ok: true }));
  const { api } = sellerApi({ answer: new ApiRequestError(503, "UPLOADS_NOT_CONFIGURED", "Photo upload is not available right now") });
  await assert.rejects(api.uploadListingPhoto(photo), { code: "UPLOADS_NOT_CONFIGURED" });
  assert.equal(fetch.mock.callCount(), 0);
});
