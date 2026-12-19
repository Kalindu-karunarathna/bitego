import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { priceTypeOf } = load("../formParts.tsx");

test("a price of zero opens the form as free", () => {
  assert.equal(priceTypeOf({ price: 0, originalPrice: 500 }), "free");
  assert.equal(priceTypeOf({ price: 0, originalPrice: 0 }), "free");
});

test("a price below the original opens the form as discounted", () => {
  assert.equal(priceTypeOf({ price: 200, originalPrice: 500 }), "discounted");
});

test("equal prices open the form as a custom price", () => {
  assert.equal(priceTypeOf({ price: 500, originalPrice: 500 }), "custom");
});
