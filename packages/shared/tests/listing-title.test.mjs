import assert from "node:assert/strict";
import test from "node:test";
import { listing, listingErrors, schemas } from "./seller-schemas.mjs";

test("a complete listing is valid", () => {
  assert.deepEqual(listingErrors({}), {});
});

test("the food name needs at least 2 characters, not counting spaces", () => {
  assert.equal(listingErrors({ title: " A " }).title, "Enter the food name");
  assert.deepEqual(listingErrors({ title: "Tea" }), {});
});

test("the food name can have at most 120 characters", () => {
  assert.deepEqual(listingErrors({ title: "a".repeat(120) }), {});
  assert.equal(listingErrors({ title: "a".repeat(121) }).title, "The name is too long");
});

test("spaces around the food name are removed", () => {
  assert.equal(schemas.createListingSchema.parse({ ...listing, title: "  Kottu  " }).title, "Kottu");
});
