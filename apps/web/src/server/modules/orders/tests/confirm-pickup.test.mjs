import assert from "node:assert/strict";
import test from "node:test";
import { orderRow, ordersService } from "./orders-setup.mjs";

function confirm(changed = { count: 1 }) {
  const { service, prisma } = ordersService({
    "reservation.findFirst": orderRow(),
    "reservation.updateMany": changed,
    "reservation.count": 1,
    "reservation.findUniqueOrThrow": orderRow({ status: "PICKED_UP", pickedUpAt: new Date("2026-12-17T09:00:00Z") }),
  });
  return { prisma, result: service.confirmPickup("business-1", "user-1", "AB12CD") };
}

test("a valid code marks the order as picked up", async () => {
  const { prisma, result } = confirm();
  const order = await result;
  assert.equal(order.status, "PICKED_UP");
  const update = prisma.callsTo("reservation.updateMany")[0];
  assert.deepEqual(update.where, { id: "reservation-1", status: "CONFIRMED" });
  assert.equal(update.data.status, "PICKED_UP");
  assert.ok(update.data.pickedUpAt instanceof Date);
});

test("the pickup is written to the audit log", async () => {
  const { prisma, result } = confirm();
  await result;
  const { data } = prisma.callsTo("auditLog.create")[0];
  assert.equal(data.action, "RESERVATION_PICKED_UP");
  assert.deepEqual(data.metadata, { listingId: "listing-1", quantity: 2 });
});

test("the same code cannot be used twice at the same moment", async () => {
  const { prisma, result } = confirm({ count: 0 });
  await assert.rejects(result, { code: "ALREADY_PICKED_UP" });
  assert.equal(prisma.callsTo("auditLog.create").length, 0);
});
