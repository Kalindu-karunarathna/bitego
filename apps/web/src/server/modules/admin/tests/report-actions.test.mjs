import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

mock.method(console, "error", () => {});

function createReport(answers) {
  const prisma = fakePrisma({ "report.create": { id: "report-1" }, ...answers });
  const service = loadModule(new URL("../../reports/reports.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { prisma, report: (input) => service.createReport("user-1", { listingId: "listing-1", type: "FAKE", ...input }) };
}

const reportRow = {
  id: "report-1", listingId: "listing-1", type: "FAKE", description: null, status: "RESOLVED", createdAt: new Date(), reviewedAt: new Date(), adminNote: null,
  reporter: { id: "user-1", fullName: "U", email: "u@example.com" }, reviewedBy: { fullName: "Admin" },
  listing: { id: "listing-1", title: "Rice", status: "CANCELLED", images: [], business: { id: "shop-1", name: "Green Leaf", status: "ACTIVE", ownerId: "owner-1", owner: { status: "ACTIVE" } } },
};

function reviewReport(action, { claimed = { count: 1 }, ownerId = "owner-1" } = {}) {
  const notified = [];
  const prisma = fakePrisma({
    "report.findUnique": { id: "report-1", listingId: "listing-1", listing: { businessId: "shop-1", business: { ownerId } } },
    "report.updateMany": claimed,
    "foodListing.findMany": (args) =>
      args.where.businessId ? [{ id: "listing-1" }, { id: "listing-2" }] : [{ id: "listing-1", title: "Rice" }, { id: "listing-2", title: "Bread" }].filter((l) => args.where.id.in.includes(l.id)),
    "reservation.findMany": [{ id: "r1", buyerId: "buyer-1", listingId: "listing-1", quantity: 2 }, { id: "r2", buyerId: "buyer-2", listingId: "listing-1", quantity: 1 }],
    "user.findUniqueOrThrow": { role: "BUSINESS" },
    "report.findUniqueOrThrow": reportRow,
    "report.groupBy": [{ listingId: "listing-1", _count: { _all: 2 } }],
  });
  const service = loadModule(new URL("../reports.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": { notify: async (n) => void notified.push(n) },
  });
  return { prisma, notified, result: service.reviewReport("report-1", "admin-1", { action }) };
}

test("a user can report a listing once while it is being reviewed", async () => {
  const ok = createReport({ "foodListing.findUnique": { id: "listing-1", business: { ownerId: "owner-1" } }, "report.findFirst": null });
  assert.deepEqual(await ok.report({ description: "" }), { id: "report-1", status: "PENDING" });
  assert.equal(ok.prisma.callsTo("report.create")[0].data.description, null);
  const again = createReport({ "foodListing.findUnique": { id: "listing-1", business: { ownerId: "owner-1" } }, "report.findFirst": { id: "report-0" } });
  await assert.rejects(again.report({}), { code: "ALREADY_REPORTED" });
});

test("a seller cannot report their own listing", async () => {
  const own = createReport({ "foodListing.findUnique": { id: "listing-1", business: { ownerId: "user-1" } } });
  await assert.rejects(own.report({}), { status: 403, code: "CANNOT_REPORT_OWN_LISTING" });
  await assert.rejects(createReport({ "foodListing.findUnique": null }).report({}), { code: "LISTING_NOT_FOUND" });
});

test("dismissing a report changes nothing else", async () => {
  const { prisma, result } = reviewReport("DISMISS");
  await result;
  assert.equal(prisma.callsTo("report.updateMany")[0].data.status, "REJECTED");
  assert.equal(prisma.callsTo("foodListing.updateMany").length, 0);
  assert.equal(prisma.callsTo("auditLog.create")[0].data.action, "REPORT_DISMISSED");
});

test("a report can be decided only once", async () => {
  await assert.rejects(reviewReport("RESOLVE", { claimed: { count: 0 } }).result, { code: "REPORT_ALREADY_HANDLED" });
});

test("hiding a listing cancels it and its reservations, and tells the buyers", async () => {
  const { prisma, notified, result } = reviewReport("HIDE_LISTING");
  assert.equal((await result).listingReportCount, 2);
  assert.deepEqual(prisma.callsTo("foodListing.updateMany")[0].data, { status: "CANCELLED" });
  assert.deepEqual(prisma.callsTo("foodListing.update")[0], { where: { id: "listing-1" }, data: { quantityAvailable: { increment: 3 } } });
  assert.deepEqual(notified.map((n) => n.userId), ["buyer-1", "buyer-2"]);
  assert.equal(notified[0].message, "Rice was removed by BiteGo. Your reservation is cancelled.");
});

test("other open reports about the same listing are closed too", async () => {
  const { prisma, result } = reviewReport("HIDE_LISTING");
  await result;
  const closed = prisma.callsTo("report.updateMany")[1];
  assert.deepEqual(closed.where, { listingId: { in: ["listing-1"] }, status: "PENDING", id: { not: "report-1" } });
});

test("blocking a business suspends the shop, blocks the owner and cancels all its listings", async () => {
  const { prisma, result } = reviewReport("BLOCK_BUSINESS");
  await result;
  assert.deepEqual(prisma.callsTo("business.update")[0], { where: { id: "shop-1" }, data: { status: "SUSPENDED" } });
  assert.deepEqual(prisma.callsTo("user.update")[0], { where: { id: "owner-1" }, data: { status: "BLOCKED" } });
  assert.deepEqual(prisma.callsTo("foodListing.updateMany")[0].where.id, { in: ["listing-1", "listing-2"] });
});

test("an admin cannot block their own business", async () => {
  const { prisma, result } = reviewReport("BLOCK_BUSINESS", { ownerId: "admin-1" });
  await assert.rejects(result, { code: "CANNOT_CHANGE_SELF" });
  assert.equal(prisma.callsTo("report.updateMany").length, 0);
});
