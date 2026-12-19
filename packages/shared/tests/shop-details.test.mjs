import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const shopErrors = (changes) => errorsOf(schemas.updateBusinessSchema, changes);

test("editing the shop needs at least one change", () => {
  assert.equal(shopErrors({}).form, "Nothing to update");
});

test("the name, address and city cannot be empty", () => {
  const errors = shopErrors({ name: " ", addressLine: " ", city: " " });
  assert.deepEqual(errors, {
    name: "Enter the business name",
    addressLine: "Enter the shop address",
    city: "Enter the city",
  });
});

test("only known business types are accepted", () => {
  assert.deepEqual(shopErrors({ type: "BAKERY" }), {});
  assert.equal(shopErrors({ type: "BANK" }).type, "Choose a business type");
});

test("null clears the description and the district", () => {
  assert.deepEqual(shopErrors({ description: null, district: null }), {});
});
