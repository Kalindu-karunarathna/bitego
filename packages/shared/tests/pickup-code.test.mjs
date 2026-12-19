import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const { pickupCodeSchema } = schemas;

test("lowercase codes and extra spaces are accepted", () => {
  assert.equal(pickupCodeSchema.parse({ code: " ab12cd " }).code, "AB12CD");
});

test("the code must be exactly 6 letters or digits", () => {
  for (const code of ["", "AB12C", "AB12CDE", "AB-2CD", "AB 2CD"]) {
    assert.equal(errorsOf(pickupCodeSchema, { code }).code, "Enter the 6-character pickup code", code);
  }
});
