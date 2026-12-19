import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const userRow = (data = {}) => ({ id: "user-1", email: "a@example.com", fullName: "A", phone: null, role: "CUSTOMER", status: "ACTIVE", createdAt: new Date("2026-12-01T00:00:00Z"), business: null, ...data });

function users(answers = {}) {
  const prisma = fakePrisma({ "user.findUnique": { id: "user-1", role: "CUSTOMER" }, "user.update": ({ data }) => userRow(data), ...answers });
  const service = loadModule(new URL("../users.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { service, prisma };
}

test("an admin can block and unblock a user, and it is written to the audit log", async () => {
  const { service, prisma } = users();
  assert.equal((await service.setUserStatus("user-1", "admin-1", "BLOCKED")).status, "BLOCKED");
  await service.setUserStatus("user-1", "admin-1", "ACTIVE");
  assert.deepEqual(prisma.callsTo("auditLog.create").map((a) => a.data.action), ["USER_BLOCKED", "USER_UNBLOCKED"]);
});

test("an admin cannot block their own account", async () => {
  const { service, prisma } = users();
  await assert.rejects(service.setUserStatus("admin-1", "admin-1", "BLOCKED"), { code: "CANNOT_CHANGE_SELF" });
  assert.equal(prisma.callsTo("user.update").length, 0);
});

test("admin accounts are protected", async () => {
  const { service } = users({ "user.findUnique": { id: "admin-2", role: "ADMIN" } });
  await assert.rejects(service.setUserStatus("admin-2", "admin-1", "BLOCKED"), { status: 403, code: "ADMIN_PROTECTED" });
});

test("an unknown user is reported as not found", async () => {
  await assert.rejects(users({ "user.findUnique": null }).service.setUserStatus("user-9", "admin-1", "BLOCKED"), { code: "USER_NOT_FOUND" });
});

test("the user list can be searched by name or email", async () => {
  const { service, prisma } = users({ "user.findMany": [userRow({ business: { name: "Green Leaf" } })] });
  const [user] = await service.listUsers({ role: "BUSINESS", q: "nimal" });
  assert.equal(user.businessName, "Green Leaf");
  const { where } = prisma.callsTo("user.findMany")[0];
  assert.equal(where.role, "BUSINESS");
  assert.deepEqual(where.OR, [{ email: { contains: "nimal", mode: "insensitive" } }, { fullName: { contains: "nimal", mode: "insensitive" } }]);
});
