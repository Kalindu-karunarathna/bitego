import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { savePercent } = load("../design.ts");

test("the saving is rounded to a whole percent", () => {
  assert.equal(savePercent(1000, 400), 60);
  assert.equal(savePercent(300, 200), 33);
});

test("free food saves 100 percent", () => {
  assert.equal(savePercent(500, 0), 100);
});

test("there is no saving when the price is not lower", () => {
  assert.equal(savePercent(500, 500), 0);
  assert.equal(savePercent(500, 600), 0);
});

test("an original price of zero does not divide by zero", () => {
  assert.equal(savePercent(0, 0), 0);
});
