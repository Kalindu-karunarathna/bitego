import assert from "node:assert/strict";
import test from "node:test";
import { listing, listingErrors } from "./seller-schemas.mjs";

test("the pickup end must be after the start", () => {
  const message = "The pickup end must be after the start";
  assert.equal(listingErrors({ pickupEnd: "2026-12-17T11:59:00Z" }).pickupEnd, message);
  assert.equal(listingErrors({ pickupEnd: listing.pickupStart }).pickupEnd, message);
});

test("times in different time zones are compared correctly", () => {
  // 17:00 in Sri Lanka is 11:30 UTC, which is before the 12:00 UTC start.
  assert.ok(listingErrors({ pickupEnd: "2026-12-17T17:00:00+05:30" }).pickupEnd);
  assert.deepEqual(listingErrors({ pickupEnd: "2026-12-17T18:00:00+05:30" }), {});
});

test("a time that is missing or not a date is rejected", () => {
  assert.equal(listingErrors({ pickupStart: undefined }).pickupStart, "Choose the pickup start time");
  assert.equal(listingErrors({ pickupEnd: "tomorrow" }).pickupEnd, "Choose the pickup end time");
});
