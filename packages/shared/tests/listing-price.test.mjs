import assert from "node:assert/strict";
import test from "node:test";
import { listingErrors } from "./seller-schemas.mjs";

test("prices cannot be negative", () => {
  assert.equal(listingErrors({ price: -1 }).price, "The price cannot be negative");
  assert.equal(listingErrors({ originalPrice: -1, price: -1 }).originalPrice, "The original price cannot be negative");
});

test("prices have an upper limit", () => {
  assert.equal(listingErrors({ originalPrice: 10000000 }).originalPrice, "The original price is too high");
});

test("a missing price asks the seller to enter it", () => {
  assert.equal(listingErrors({ price: undefined }).price, "Enter the price");
  assert.equal(listingErrors({ originalPrice: undefined }).originalPrice, "Enter the original price");
});
