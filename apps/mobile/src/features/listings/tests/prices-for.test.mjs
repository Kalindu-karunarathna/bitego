import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { pricesFor } = load("../formParts.tsx");

test("free food has a price of zero and keeps the original price", () => {
  assert.deepEqual(pricesFor("free", "250", "500"), { price: 0, originalPrice: 500 });
});

test("free food can leave the original price empty", () => {
  assert.deepEqual(pricesFor("free", "", ""), { price: 0, originalPrice: 0 });
});

test("discounted food uses both prices", () => {
  assert.deepEqual(pricesFor("discounted", "250", "1,000"), { price: 250, originalPrice: 1000 });
});

test("a custom price is also the original price", () => {
  assert.deepEqual(pricesFor("custom", "300", "999"), { price: 300, originalPrice: 300 });
});

test("an empty price stays missing so the form can ask for it", () => {
  assert.equal(pricesFor("discounted", "", "500").price, undefined);
});
