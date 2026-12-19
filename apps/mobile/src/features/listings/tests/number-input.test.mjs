import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { toNumber } = load("../formParts.tsx");

test("an empty input is missing, not zero", () => {
  assert.equal(toNumber(""), undefined);
  assert.equal(toNumber("   "), undefined);
});

test("numbers can have commas and decimals", () => {
  assert.equal(toNumber("1,250.50"), 1250.5);
  assert.equal(toNumber("0"), 0);
});

test("text that is not a number is never accepted as one", () => {
  assert.ok(Number.isNaN(toNumber("abc")));
});
