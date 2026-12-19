import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const locationErrors = (location) => errorsOf(schemas.updateBusinessSchema, location);

test("latitude and longitude must be sent together", () => {
  const message = "Send both latitude and longitude";
  assert.equal(locationErrors({ latitude: 6.9 }).latitude, message);
  assert.equal(locationErrors({ longitude: 79.8 }).latitude, message);
  assert.deepEqual(locationErrors({ latitude: 6.9271, longitude: 79.8612 }), {});
});

test("zero is a real coordinate", () => {
  assert.deepEqual(locationErrors({ latitude: 0, longitude: 0 }), {});
});

test("coordinates outside the map are rejected", () => {
  assert.ok(locationErrors({ latitude: 91, longitude: 79.8 }).latitude);
  assert.ok(locationErrors({ latitude: 6.9, longitude: -181 }).longitude);
});
