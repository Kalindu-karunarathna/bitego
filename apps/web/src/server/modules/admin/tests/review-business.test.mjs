import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

mock.method(console, "error", () => {});

const shopRow = (status) => ({
  id: "shop-1", name: "Green Leaf", type: "CAFE", status, registrationNo: null, description: null, contactNo: "0771234567",
  addressLine: "1 Main St", city: "Kandy", district: null, latitude: 7.29, longitude: 80.63, createdAt: new Date("2026-12-01T00:00:00Z"),
  owner: { id: "owner-1", fullName: "Owner", email: "owner@example.com", phone: null },
  verifications: [],
});

function review(decision, remarks, { changed = { count: 1 }, exists = true, latest = { id: "v1" }, notify } = {}) {
  const notified = [];
  const prisma = fakePrisma({
    "business.findUnique": exists ? { id: "shop-1" } : null,
    "business.updateMany": changed,
    "businessVerification.findFirst": latest,
    "business.findUniqueOrThrow": shopRow(decision === "APPROVE" ? "ACTIVE" : "REJECTED"),
  });
  const service = loadModule(new URL("../businesses.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": { notify: notify ?? (async (n) => void notified.push(n)) },
  });
  return { prisma, notified, result: service.reviewBusiness("shop-1", "admin-1", decision, remarks) };
}

test("approving a pending or rejected business makes it active", async () => {
  const { prisma, result } = review("APPROVE");
  assert.equal((await result).status, "ACTIVE");
  assert.deepEqual(prisma.callsTo("business.updateMany")[0], { where: { id: "shop-1", status: { in: ["PENDING", "REJECTED"] } }, data: { status: "ACTIVE" } });
});

test("only pending businesses can be rejected", async () => {
  const { prisma, result } = review("REJECT", "Unclear document");
  await result;
  assert.deepEqual(prisma.callsTo("business.updateMany")[0].where.status, { in: ["PENDING"] });
  await assert.rejects(review("REJECT", "x", { changed: { count: 0 } }).result, { code: "INVALID_STATE", message: "Only pending businesses can be rejected" });
});

test("the decision is saved on the latest verification request", async () => {
  const { prisma, result } = review("REJECT", "  Unclear document  ");
  await result;
  const { where, data } = prisma.callsTo("businessVerification.update")[0];
  assert.deepEqual(where, { id: "v1" });
  assert.equal(data.status, "REJECTED");
  assert.equal(data.remarks, "Unclear document");
  assert.equal(data.reviewedById, "admin-1");
  const none = review("APPROVE", undefined, { latest: null });
  await none.result;
  assert.equal(none.prisma.callsTo("businessVerification.create")[0].data.status, "APPROVED");
});

test("the owner is told, with the reason for a rejection", async () => {
  const approved = review("APPROVE");
  await approved.result;
  assert.equal(approved.notified[0].message, "Green Leaf is approved. You can now post surplus food.");
  const rejected = review("REJECT", "Unclear document");
  await rejected.result;
  assert.deepEqual([rejected.notified[0].userId, rejected.notified[0].type], ["owner-1", "BUSINESS_REJECTED"]);
  assert.equal(rejected.notified[0].message, "Green Leaf was not approved. Unclear document");
});

test("the decision is written to the audit log", async () => {
  const { prisma, result } = review("REJECT", "Unclear document");
  await result;
  assert.deepEqual(prisma.callsTo("auditLog.create")[0].data.metadata, { remarks: "Unclear document" });
});

test("a failed notification does not undo the decision", async () => {
  const { result } = review("APPROVE", undefined, { notify: async () => { throw new Error("push is down"); } });
  assert.equal((await result).status, "ACTIVE");
});

test("an unknown business is reported as not found", async () => {
  await assert.rejects(review("APPROVE", undefined, { exists: false }).result, { status: 404, code: "BUSINESS_NOT_FOUND" });
});
