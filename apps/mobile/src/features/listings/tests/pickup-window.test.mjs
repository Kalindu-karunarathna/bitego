import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "./load.mjs";

const { formatWindow } = load("../design.ts");
mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 17, 10, 0) });
const iso = (day, hours, minutes = 0) => new Date(2026, 11, day, hours, minutes).toISOString();

test("a window on one day shows the day once", () => {
  assert.equal(formatWindow(iso(17, 18), iso(17, 20, 30)), "Today, 6:00 PM – 8:30 PM");
});

test("a window that passes midnight shows both days", () => {
  assert.equal(formatWindow(iso(17, 22), iso(18, 1)), "Today 10:00 PM – Tomorrow 1:00 AM");
});
