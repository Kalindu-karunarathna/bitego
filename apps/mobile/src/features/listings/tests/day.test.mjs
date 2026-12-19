import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "./load.mjs";

const { formatDay, isToday } = load("../design.ts");
mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 31, 22, 0) });

test("days next to today are shown as words", () => {
  assert.equal(formatDay(new Date(2026, 11, 31, 0, 0)), "Today");
  assert.equal(formatDay(new Date(2027, 0, 1, 1, 0)), "Tomorrow");
  assert.equal(formatDay(new Date(2026, 11, 30, 23, 59)), "Yesterday");
});

test("other days are shown as a short date", () => {
  assert.equal(formatDay(new Date(2027, 0, 2)), "Jan 2");
  assert.equal(formatDay(new Date(2026, 11, 29)), "Dec 29");
});

test("isToday ignores the time of day", () => {
  assert.equal(isToday(new Date(2026, 11, 31, 23, 59)), true);
  assert.equal(isToday(new Date(2027, 0, 1, 0, 0)), false);
});
