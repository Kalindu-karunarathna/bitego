import assert from "node:assert/strict";
import test from "node:test";
import { listingErrors } from "./seller-schemas.mjs";

test("the quantity must be between 1 and 10000", () => {
  assert.equal(listingErrors({ quantityTotal: 0 }).quantityTotal, "Quantity must be at least 1");
  assert.equal(listingErrors({ quantityTotal: 10001 }).quantityTotal, "Quantity is too high");
  assert.deepEqual(listingErrors({ quantityTotal: 1 }), {});
  assert.deepEqual(listingErrors({ quantityTotal: 10000 }), {});
});

test("the quantity must be a whole number", () => {
  assert.equal(listingErrors({ quantityTotal: 2.5 }).quantityTotal, "Quantity must be a whole number");
});

test("a missing quantity asks the seller to enter it", () => {
  assert.equal(listingErrors({ quantityTotal: undefined }).quantityTotal, "Enter the quantity");
  assert.equal(listingErrors({ quantityTotal: NaN }).quantityTotal, "Enter the quantity");
});
