import assert from "node:assert/strict";
import test from "node:test";
import { orderRow, ordersService } from "./orders-setup.mjs";

function list(filter, listingId, rows = [orderRow()]) {
  const { service, prisma } = ordersService({ "reservation.findMany": rows });
  return { result: service.listOrders("business-1", filter, listingId), query: () => prisma.callsTo("reservation.findMany")[0] };
}

test("only reservations on the business's own listings are loaded", async () => {
  const all = list("ALL");
  await all.result;
  assert.deepEqual(all.query().where, { listing: { businessId: "business-1" } });
});

test("the status and listing filters are added to the query", async () => {
  const filtered = list("PICKED_UP", "listing-1");
  await filtered.result;
  assert.deepEqual(filtered.query().where, { listing: { businessId: "business-1" }, listingId: "listing-1", status: "PICKED_UP" });
});

test("waiting orders are sorted by the pickup end, others by newest first", async () => {
  const waiting = list("CONFIRMED");
  await waiting.result;
  assert.deepEqual(waiting.query().orderBy, { listing: { pickupEnd: "asc" } });
  const all = list("ALL");
  await all.result;
  assert.deepEqual(all.query().orderBy, { createdAt: "desc" });
});

test("orders show the buyer type, prices as numbers and the main photo", async () => {
  const rows = [orderRow({ buyer: { fullName: "Cafe 7", role: "BUSINESS", phone: null }, listing: { ...orderRow().listing, images: [] } })];
  const [order] = await list("ALL", undefined, rows).result;
  assert.deepEqual(order.buyer, { fullName: "Cafe 7", isBusiness: true, phone: null });
  assert.equal(order.totalPrice, 400);
  assert.equal(order.listing.imageUrl, null);
  assert.equal(order.listing.pickupEnd, "2026-12-17T12:00:00.000Z");
});
