import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, listingErrors, schemas } from "./seller-schemas.mjs";

const id = "7b0c2f9e-3d41-4c58-9a67-1e2f3a4b5c6d";
const key = `listings/${id}/${id}.jpg`;

test("a listing can have no photos or up to 5", () => {
  assert.deepEqual(listingErrors({ imageKeys: [] }), {});
  assert.deepEqual(listingErrors({ imageKeys: Array(5).fill(key) }), {});
  assert.equal(listingErrors({ imageKeys: Array(6).fill(key) }).imageKeys, "Add at most 5 photos");
});

test("only photo keys made by the upload service are accepted", () => {
  const wrong = [
    "https://example.com/photo.jpg",
    `listings/${id}/${id}.svg`,
    `listings/${id}/../${id}.jpg`,
    `profiles/${id}/${id}.jpg`,
  ];
  for (const value of wrong) {
    assert.equal(errorsOf(schemas.addListingImageSchema, { key: value }).key, "Invalid photo", value);
  }
  assert.deepEqual(errorsOf(schemas.addListingImageSchema, { key }), {});
});
