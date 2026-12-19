import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const typeError = (contentType) => errorsOf(schemas.listingImageUploadSchema, { contentType }).contentType;

test("JPG, PNG and WebP photos can be uploaded", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"]) assert.equal(typeError(type), undefined, type);
});

test("other file types are rejected", () => {
  for (const type of ["image/gif", "image/svg+xml", "application/pdf", "", undefined]) {
    assert.equal(typeError(type), "Use a JPG, PNG or WebP photo", String(type));
  }
});
