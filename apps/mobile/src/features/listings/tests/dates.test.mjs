import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { formatLongDate, formatShortDate, weekdayLetter } = load("../design.ts");
const date = new Date(2026, 4, 19);

test("the long date has the weekday and the full month name", () => {
  assert.equal(formatLongDate(date), "Tuesday, 19 May");
});

test("the short date has the year", () => {
  assert.equal(formatShortDate(date), "May 19, 2026");
  assert.equal(formatShortDate(new Date(2026, 11, 1)), "Dec 1, 2026");
});

test("the activity chart uses the first letter of the weekday", () => {
  assert.equal(weekdayLetter(date), "T");
  assert.equal(weekdayLetter(new Date(2026, 4, 17)), "S");
});
