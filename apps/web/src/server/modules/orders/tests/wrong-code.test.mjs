import assert from "node:assert/strict";
import test from "node:test";
import { orderRow, ordersService } from "./orders-setup.mjs";

function verify(row) {
  const { service, prisma } = ordersService({ "reservation.findFirst": row });
  return { prisma, result: service.verifyPickupCode("business-1", "AB12CD") };
}

test("the code is only looked up among the shop's own reservations", async () => {
  const { prisma, result } = verify(orderRow());
  await result;
  assert.deepEqual(prisma.callsTo("reservation.findFirst")[0].where, { pickupCode: "AB12CD", listing: { businessId: "business-1" } });
});

test("an unknown code or another shop's code gets the same answer", async () => {
  await assert.rejects(verify(null).result, { status: 404, code: "INVALID_CODE", message: "This pickup code is not valid for your shop" });
});

test("a code that was already used is refused", async () => {
  await assert.rejects(verify(orderRow({ status: "PICKED_UP" })).result, { code: "ALREADY_PICKED_UP" });
});

test("a cancelled or expired reservation is refused", async () => {
  for (const status of ["CANCELLED", "EXPIRED"]) {
    await assert.rejects(verify(orderRow({ status })).result, { code: "RESERVATION_NOT_ACTIVE" }, status);
  }
});

test("checking a code does not mark the order as picked up", async () => {
  const { prisma, result } = verify(orderRow());
  assert.equal((await result).status, "CONFIRMED");
  assert.equal(prisma.callsTo("reservation.updateMany").length, 0);
});
