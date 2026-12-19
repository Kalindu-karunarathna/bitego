import assert from "node:assert/strict";
import test from "node:test";
import { ID, admin, auth, errorsOf } from "./schemas.mjs";

const { registerSchema } = auth;
const customer = { role: "CUSTOMER", email: " Nimal@Example.com ", password: "password1", fullName: "Nimal Perera" };
const shop = {
  name: "Green Leaf",
  type: "CAFE",
  contactNo: "0771234567",
  addressLine: "12 Main Street",
  city: "Kandy",
  latitude: 7.29,
  longitude: 80.63,
};

test("a customer can register, and the email is saved in lowercase", () => {
  assert.equal(registerSchema.parse(customer).email, "nimal@example.com");
});

test("nobody can register as an admin", () => {
  assert.ok(Object.keys(errorsOf(registerSchema, { ...customer, role: "ADMIN" })).length > 0);
});

test("the password must be 8 to 72 characters", () => {
  assert.equal(errorsOf(registerSchema, { ...customer, password: "pass123" }).password, "Password must be at least 8 characters");
  assert.equal(errorsOf(registerSchema, { ...customer, password: "a".repeat(73) }).password, "Password must be at most 72 characters");
});

test("a business account needs its shop details and location", () => {
  assert.deepEqual(errorsOf(registerSchema, { ...customer, role: "BUSINESS", business: shop }), {});
  assert.ok(errorsOf(registerSchema, { ...customer, role: "BUSINESS" }).business);
  assert.equal(errorsOf(registerSchema, { ...customer, role: "BUSINESS", business: { ...shop, latitude: undefined } })["business.latitude"], "Set your shop location");
});

test("rejecting a business needs a written reason", () => {
  assert.equal(errorsOf(admin.rejectBusinessSchema, { remarks: "  no " }).remarks, "Write a reason for the business");
  assert.deepEqual(errorsOf(admin.rejectBusinessSchema, { remarks: "Document is unclear" }), {});
});

test("an admin can only block or unblock users", () => {
  assert.deepEqual(errorsOf(admin.setUserStatusSchema, { status: "BLOCKED" }), {});
  assert.ok(errorsOf(admin.setUserStatusSchema, { status: "INACTIVE" }).status);
});

test("new categories are suitable for businesses unless chosen otherwise", () => {
  assert.equal(admin.createCategorySchema.parse({ name: "Bread" }).b2bSuitability, "SUITABLE");
  assert.equal(errorsOf(admin.createCategorySchema, { name: "B" }).name, "Name is too short");
  assert.equal(errorsOf(admin.updateCategorySchema, {}).form, "Nothing to update");
});

test("a report needs a listing and a known reason", () => {
  assert.deepEqual(errorsOf(admin.createReportSchema, { listingId: ID, type: "FAKE" }), {});
  assert.ok(errorsOf(admin.createReportSchema, { listingId: ID, type: "BORING" }).type);
  assert.ok(errorsOf(admin.createReportSchema, { listingId: ID, type: "SPAM", description: "a".repeat(501) }).description);
  assert.ok(errorsOf(admin.reviewReportSchema, { action: "DELETE_ALL" }).action);
});
