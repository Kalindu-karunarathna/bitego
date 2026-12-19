import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, schemas } from "./seller-schemas.mjs";

const { updateBusinessSchema } = schemas;

test("phone numbers can be local or international", () => {
  for (const contactNo of ["0771234567", "+94771234567"]) {
    assert.deepEqual(errorsOf(updateBusinessSchema, { contactNo }), {}, contactNo);
  }
});

test("phone numbers that are too short or have letters are rejected", () => {
  for (const contactNo of ["12345", "077-1234567", "call me"]) {
    assert.equal(errorsOf(updateBusinessSchema, { contactNo }).contactNo, "Enter a valid phone number", contactNo);
  }
});

test("the email is saved in lowercase without spaces", () => {
  assert.equal(updateBusinessSchema.parse({ email: " Shop@Example.COM " }).email, "shop@example.com");
});

test("the email can be cleared but not be invalid", () => {
  assert.deepEqual(errorsOf(updateBusinessSchema, { email: null }), {});
  assert.equal(errorsOf(updateBusinessSchema, { email: "shop@" }).email, "Enter a valid email address");
});
