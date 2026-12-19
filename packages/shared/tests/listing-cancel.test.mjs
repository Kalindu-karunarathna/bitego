import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const { cancelListingSchema } = schemas;

test("a listing can be cancelled without a reason", () => {
  assert.deepEqual(errorsOf(cancelListingSchema, {}), {});
});

test("spaces around the reason are removed", () => {
  assert.equal(cancelListingSchema.parse({ reason: "  Food was sold  " }).reason, "Food was sold");
});

test("the reason can have at most 200 characters", () => {
  assert.deepEqual(errorsOf(cancelListingSchema, { reason: "a".repeat(200) }), {});
  assert.equal(errorsOf(cancelListingSchema, { reason: "a".repeat(201) }).reason, "The reason is too long");
});
