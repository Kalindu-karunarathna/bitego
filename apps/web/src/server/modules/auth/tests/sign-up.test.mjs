import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

mock.method(console, "error", () => {});

const customer = { role: "CUSTOMER", email: "nimal@example.com", password: "password1", fullName: "Nimal Perera", phone: "0771234567" };
const business = {
  ...customer,
  role: "BUSINESS",
  business: { name: "Green Leaf", type: "CAFE", registrationNo: "PV-1", contactNo: "0771234567", addressLine: "1 Main St", city: "Kandy", latitude: 7.29, longitude: 80.63 },
};

function signUp({ answers = {}, created = { data: { user: { id: "auth-1" } }, error: null } } = {}) {
  const deleted = [];
  const prisma = fakePrisma({
    "user.findFirst": null,
    "business.findUnique": null,
    "user.create": ({ data }) => ({ id: data.id, email: data.email, fullName: data.fullName, role: data.role, status: "ACTIVE" }),
    "business.create": ({ data }) => ({ id: "shop-1", name: data.name, status: data.status }),
    ...answers,
  });
  const admin = { auth: { admin: { createUser: async () => created, deleteUser: async (id) => void deleted.push(id) } } };
  const service = loadModule(new URL("../auth.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/lib/supabase": { supabaseAdmin: () => admin },
  });
  return { service, prisma, deleted };
}

test("a customer account is created with the login id", async () => {
  const { service } = signUp();
  const result = await service.registerAccount(customer);
  assert.equal(result.user.id, "auth-1");
  assert.equal(result.business, null);
});

test("a business account starts as pending, with a verification request", async () => {
  const { service, prisma } = signUp();
  const result = await service.registerAccount(business);
  assert.deepEqual(result.business, { id: "shop-1", name: "Green Leaf", status: "PENDING" });
  assert.equal(prisma.callsTo("business.create")[0].data.ownerId, "auth-1");
  assert.deepEqual(prisma.callsTo("businessVerification.create")[0].data, { businessId: "shop-1", documentUrl: null });
});

test("an email or phone number that is already used is refused", async () => {
  const email = signUp({ answers: { "user.findFirst": { email: "nimal@example.com" } } });
  await assert.rejects(email.service.registerAccount(customer), { status: 409, code: "ACCOUNT_EXISTS", message: "An account with this email already exists" });
  const phone = signUp({ answers: { "user.findFirst": { email: "other@example.com" } } });
  await assert.rejects(phone.service.registerAccount(customer), { message: "This phone number is already used" });
});

test("a business registration number can be used only once", async () => {
  const { service } = signUp({ answers: { "business.findUnique": { id: "shop-0" } } });
  await assert.rejects(service.registerAccount(business), { code: "REGISTRATION_NO_EXISTS" });
});

test("login service errors are shown in plain words", async () => {
  const fail = (code) => signUp({ created: { data: { user: null }, error: { code } } }).service.registerAccount(customer);
  await assert.rejects(fail("email_exists"), { code: "ACCOUNT_EXISTS" });
  await assert.rejects(fail("weak_password"), { status: 400, code: "WEAK_PASSWORD" });
  await assert.rejects(fail("unexpected"), { status: 502, code: "AUTH_PROVIDER_ERROR" });
});

test("if saving the profile fails, the login account is deleted again", async () => {
  const { service, deleted } = signUp({
    answers: {
      "user.create": () => {
        throw new Error("database is down");
      },
    },
  });
  await assert.rejects(service.registerAccount(customer), /database is down/);
  assert.deepEqual(deleted, ["auth-1"]);
});
