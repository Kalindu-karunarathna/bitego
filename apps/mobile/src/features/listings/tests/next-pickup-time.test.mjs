import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "./load.mjs";

const { nextQuarterHour } = load("../formParts.tsx");
mock.timers.enable({ apis: ["Date"] });

function nextAt(hours, minutes, seconds = 0) {
  mock.timers.setTime(Date.UTC(2026, 11, 17, hours, minutes, seconds));
  return nextQuarterHour().toISOString();
}

test("the pickup time moves up to the next quarter hour", () => {
  assert.equal(nextAt(10, 1), "2026-12-17T10:15:00.000Z");
  assert.equal(nextAt(10, 15, 1), "2026-12-17T10:30:00.000Z");
});

test("an exact quarter hour is kept", () => {
  assert.equal(nextAt(10, 45), "2026-12-17T10:45:00.000Z");
});

test("late at night the time moves to the next day", () => {
  assert.equal(nextAt(23, 50), "2026-12-18T00:00:00.000Z");
});
