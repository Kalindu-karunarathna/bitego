import assert from "node:assert/strict";
import test from "node:test";
import { ID, discovery, errorsOf, reservations } from "./schemas.mjs";

const { discoveryFiltersSchema } = discovery;
const { createReservationSchema, cancelReservationSchema, verifyPickupSchema, createReviewSchema } = reservations;

test("search filters from the web address are turned into numbers", () => {
  const filters = discoveryFiltersSchema.parse({ minPrice: "100", maxPrice: "500", limit: "5" });
  assert.deepEqual(filters, { minPrice: 100, maxPrice: 500, limit: 5 });
  assert.equal(discoveryFiltersSchema.parse({}).limit, 20);
});

test("a page can have 1 to 50 listings", () => {
  assert.ok(errorsOf(discoveryFiltersSchema, { limit: 0 }).limit);
  assert.ok(errorsOf(discoveryFiltersSchema, { limit: 51 }).limit);
});

test("the lowest price cannot be above the highest price", () => {
  assert.equal(errorsOf(discoveryFiltersSchema, { minPrice: 600, maxPrice: 500 }).maxPrice, "Minimum price cannot exceed maximum price");
  assert.deepEqual(errorsOf(discoveryFiltersSchema, { minPrice: 500, maxPrice: 500 }), {});
});

test("a search distance needs a full location", () => {
  assert.equal(errorsOf(discoveryFiltersSchema, { latitude: 6.9 }).longitude, "Latitude and longitude must be provided together");
  assert.equal(errorsOf(discoveryFiltersSchema, { radiusKm: 5 }).radiusKm, "Coordinates are required when radius is provided");
  assert.ok(errorsOf(discoveryFiltersSchema, { latitude: 6.9, longitude: 79.8, radiusKm: 101 }).radiusKm);
  assert.deepEqual(errorsOf(discoveryFiltersSchema, { latitude: 6.9, longitude: 79.8, radiusKm: 5 }), {});
});

test("a reservation needs a listing and a whole quantity of at least 1", () => {
  assert.deepEqual(errorsOf(createReservationSchema, { listingId: ID, quantity: 2 }), {});
  for (const quantity of [0, -1, 1.5]) assert.ok(errorsOf(createReservationSchema, { listingId: ID, quantity }).quantity, String(quantity));
  assert.ok(errorsOf(createReservationSchema, { listingId: "abc", quantity: 1 }).listingId);
});

test("a cancel reason is optional and at most 250 characters", () => {
  assert.deepEqual(errorsOf(cancelReservationSchema, {}), {});
  assert.ok(errorsOf(cancelReservationSchema, { reason: "a".repeat(251) }).reason);
});

test("a pickup code has only letters and numbers", () => {
  assert.equal(verifyPickupSchema.parse({ pickupCode: " 123456 " }).pickupCode, "123456");
  assert.equal(errorsOf(verifyPickupSchema, { pickupCode: "12-456" }).pickupCode, "Pickup code must contain only letters and numbers");
  assert.ok(errorsOf(verifyPickupSchema, { pickupCode: "123" }).pickupCode);
});

test("a review rating is a whole number from 1 to 5", () => {
  for (const rating of [1, 5]) assert.deepEqual(errorsOf(createReviewSchema, { reservationId: ID, rating }), {});
  for (const rating of [0, 6, 4.5]) assert.ok(errorsOf(createReviewSchema, { reservationId: ID, rating }).rating, String(rating));
  assert.ok(errorsOf(createReviewSchema, { reservationId: ID, rating: 5, comment: "a".repeat(1001) }).comment);
});
