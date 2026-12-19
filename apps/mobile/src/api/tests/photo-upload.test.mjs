import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { sellerApi, uploadLink } from "./seller-api-setup.mjs";

function s3Answers(...answers) {
  const sent = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url, init });
    return answers.shift();
  });
  return sent;
}

test.afterEach(() => mock.restoreAll());

test("the app asks our server for a link with the photo type", async () => {
  s3Answers({ ok: true });
  const { api, requests } = sellerApi({ answer: uploadLink });
  await api.uploadListingPhoto({ uri: "file:///photo.png", mimeType: "image/png" });
  assert.deepEqual(requests, [{ path: "/uploads/listing-images", method: "POST", body: { contentType: "image/png" } }]);
});

test("an unknown photo type is sent as JPG", async () => {
  for (const mimeType of ["image/heic", null, undefined]) {
    s3Answers({ ok: true });
    const { api, requests } = sellerApi({ answer: uploadLink });
    await api.uploadListingPhoto({ uri: "file:///photo", mimeType });
    assert.equal(requests[0].body.contentType, "image/jpeg", String(mimeType));
    mock.restoreAll();
  }
});

test("the photo is sent to S3 after the signed fields, and its key is returned", async () => {
  const sent = s3Answers({ ok: true });
  const { api } = sellerApi({ answer: uploadLink });
  const key = await api.uploadListingPhoto({ uri: "file:///photo.png", mimeType: "image/png" });
  assert.equal(key, "listings/business-1/photo.png");
  assert.equal(sent[0].url, "https://s3.test/upload");
  assert.equal(sent[0].init.method, "POST");
  assert.deepEqual([...sent[0].init.body.keys()], ["key", "Policy", "Content-Type", "file"]);
});

test("on the web the photo is read from the browser before it is sent", async () => {
  const sent = s3Answers({ blob: async () => new Blob(["photo"], { type: "image/png" }) }, { ok: true });
  const { api } = sellerApi({ os: "web", answer: uploadLink });
  await api.uploadListingPhoto({ uri: "blob:http://localhost/photo", mimeType: "image/png" });
  assert.equal(sent[0].url, "blob:http://localhost/photo");
  assert.ok(sent[1].init.body.get("file") instanceof Blob);
});
