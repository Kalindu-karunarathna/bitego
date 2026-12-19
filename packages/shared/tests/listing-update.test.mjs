import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const { updateListingSchema } = schemas;

test("editing needs at least one change", () => {
  assert.equal(errorsOf(updateListingSchema, {}).form, "Nothing to update");
});

test("one field can be changed on its own", () => {
  assert.deepEqual(updateListingSchema.parse({ quantityTotal: 4 }), { quantityTotal: 4 });
});

test("null clears the description and the pickup note", () => {
  assert.deepEqual(errorsOf(updateListingSchema, { description: null, pickupNote: null }), {});
});

test("changed fields still follow the listing rules", () => {
  assert.equal(errorsOf(updateListingSchema, { quantityTotal: 0 }).quantityTotal, "Quantity must be at least 1");
  assert.equal(errorsOf(updateListingSchema, { pickupNote: "a".repeat(201) }).pickupNote, "The note is too long");
});
