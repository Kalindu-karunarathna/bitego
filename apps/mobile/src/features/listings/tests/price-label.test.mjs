import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { formatPrice } = load("../design.ts");

test("a price of zero is shown as FREE", () => {
  assert.equal(formatPrice(0), "FREE");
});

test("any other price is shown as money", () => {
  assert.equal(formatPrice(1), "Rs. 1");
  assert.equal(formatPrice(0.5), "Rs. 0.50");
});
