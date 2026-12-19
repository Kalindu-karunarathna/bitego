import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { formatMoney } = load("../design.ts");

test("whole amounts are shown without cents", () => {
  assert.equal(formatMoney(250), "Rs. 250");
});

test("amounts with cents always show two decimals", () => {
  assert.equal(formatMoney(99.5), "Rs. 99.50");
});

test("large amounts get thousands separators", () => {
  assert.equal(formatMoney(1500), "Rs. 1,500");
  assert.equal(formatMoney(1234567), "Rs. 1,234,567");
  assert.equal(formatMoney(1234.5), "Rs. 1,234.50");
});
