import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { formatQuantity, unitName } = load("../design.ts");

test("one item uses the singular unit", () => {
  assert.equal(formatQuantity(1, "PORTION"), "1 portion");
  assert.equal(formatQuantity(1, "PIECE"), "1 piece");
  assert.equal(formatQuantity(1, "PACK"), "1 pack");
});

test("zero or many items use the plural unit", () => {
  assert.equal(formatQuantity(0, "PORTION"), "0 portions");
  assert.equal(formatQuantity(12, "PIECE"), "12 pieces");
});

test("kg is the same for one and many", () => {
  assert.equal(unitName(1, "KG"), "kg");
  assert.equal(unitName(5, "KG"), "kg");
});
