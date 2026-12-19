import assert from "node:assert/strict";
import test from "node:test";
import { listingErrors, schemas } from "./seller-schemas.mjs";

test("the category must be chosen", () => {
  assert.equal(listingErrors({ categoryId: "" }).categoryId, "Choose a category");
});

test("every quantity unit in the app is accepted", () => {
  for (const unit of schemas.QUANTITY_UNITS) assert.deepEqual(listingErrors({ unit }), {}, unit);
  assert.equal(listingErrors({ unit: "LITRE" }).unit, "Choose a unit");
});

test("the listing can be for customers, businesses or everyone", () => {
  for (const audience of ["CUSTOMERS_ONLY", "BUSINESSES_ONLY", "EVERYONE"]) {
    assert.deepEqual(listingErrors({ audience }), {}, audience);
  }
  assert.equal(listingErrors({ audience: "FRIENDS" }).audience, "Choose who can buy this");
});
