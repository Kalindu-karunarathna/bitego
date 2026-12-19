import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, listingErrors, schemas } from "./seller-schemas.mjs";

const message = "The price cannot be higher than the original price";

test("the price cannot be higher than the original price", () => {
  assert.equal(listingErrors({ originalPrice: 200, price: 201 }).price, message);
});

test("free food and equal prices are allowed", () => {
  assert.deepEqual(listingErrors({ price: 0 }), {});
  assert.deepEqual(listingErrors({ originalPrice: 200, price: 200 }), {});
});

test("editing checks the prices only when both are sent", () => {
  const { updateListingSchema } = schemas;
  assert.equal(errorsOf(updateListingSchema, { originalPrice: 100, price: 150 }).price, message);
  assert.deepEqual(errorsOf(updateListingSchema, { price: 150 }), {});
});
