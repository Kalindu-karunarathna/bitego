import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "./load.mjs";

const { formatEndsIn } = load("../design.ts");
const now = Date.UTC(2026, 11, 17, 10, 0);
mock.timers.enable({ apis: ["Date"], now });
const inMinutes = (minutes) => formatEndsIn(new Date(now + minutes * 60000).toISOString());

test("less than an hour is shown in minutes", () => {
  assert.equal(inMinutes(25), "25 min");
  assert.equal(inMinutes(59), "59 min");
});

test("longer times are shown in hours and minutes", () => {
  assert.equal(inMinutes(60), "1 hr");
  assert.equal(inMinutes(130), "2 hr 10 min");
});

test("a window that has ended never shows a negative time", () => {
  assert.equal(inMinutes(-15), "0 min");
});
