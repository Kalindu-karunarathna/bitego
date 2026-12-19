import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { formatTime } = load("../design.ts");
const at = (hours, minutes) => formatTime(new Date(2026, 11, 17, hours, minutes));

test("midnight and noon are shown as 12", () => {
  assert.equal(at(0, 0), "12:00 AM");
  assert.equal(at(12, 0), "12:00 PM");
});

test("morning and evening times use AM and PM", () => {
  assert.equal(at(9, 30), "9:30 AM");
  assert.equal(at(18, 45), "6:45 PM");
  assert.equal(at(23, 59), "11:59 PM");
});

test("minutes below ten keep the leading zero", () => {
  assert.equal(at(7, 5), "7:05 AM");
});
