import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, customer, decimal, listing, reservationsService } from "./reservations-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });
mock.method(console, "error", () => {});

test("the price comes from the listing, not from the buyer", async () => {
  const { service, prisma } = reservationsService();
  const reservation = await service.createReservation({ listingId: "listing-1", quantity: 3 }, customer);
  const { data } = prisma.callsTo("reservation.create")[0];
  assert.equal(data.unitPrice.value, 200);
  assert.equal(data.totalPrice.value, 600);
  assert.equal(reservation.buyerId, "buyer-1");
});

test("each reservation gets a 6-digit pickup code", async () => {
  const { service } = reservationsService();
  const reservation = await service.createReservation({ listingId: "listing-1", quantity: 1 }, customer);
  assert.match(reservation.pickupCode, /^\d{6}$/);
});

test("the quantity is taken only if enough is still available", async () => {
  const { service, prisma } = reservationsService();
  await service.createReservation({ listingId: "listing-1", quantity: 2 }, customer);
  const update = prisma.callsTo("foodListing.updateMany")[0];
  assert.deepEqual(update.where.quantityAvailable, { gte: 2 });
  assert.deepEqual(update.data, { quantityAvailable: { decrement: 2 } });
});

test("taking the last portions makes the listing sold out", async () => {
  const { service, prisma } = reservationsService({ left: 0 });
  await service.createReservation({ listingId: "listing-1", quantity: 5 }, customer);
  assert.deepEqual(prisma.callsTo("foodListing.update")[0].data, { status: "SOLD_OUT" });
  const other = reservationsService({ left: 2 });
  await other.service.createReservation({ listingId: "listing-1", quantity: 3 }, customer);
  assert.equal(other.prisma.callsTo("foodListing.update").length, 0);
});

test("asking for more than is available is refused", async () => {
  const { service } = reservationsService();
  await assert.rejects(service.createReservation({ listingId: "listing-1", quantity: 6 }, customer), { code: "INSUFFICIENT_QUANTITY" });
  const raced = reservationsService({ answers: { "foodListing.updateMany": { count: 0 } } });
  await assert.rejects(raced.service.createReservation({ listingId: "listing-1", quantity: 1 }, customer), {
    code: "INSUFFICIENT_QUANTITY",
    message: "The listing availability has changed. Please try again",
  });
});

test("the quantity must be a whole number above zero", async () => {
  const { service } = reservationsService();
  for (const quantity of [0, -2, 1.5]) {
    await assert.rejects(service.createReservation({ listingId: "listing-1", quantity }, customer), { status: 400, code: "INVALID_QUANTITY" });
  }
});

test("the buyer and the seller are both told", async () => {
  const { service, notified } = reservationsService();
  await service.createReservation({ listingId: "listing-1", quantity: 1 }, customer);
  assert.deepEqual(notified.map((n) => [n.userId, n.type]).sort(), [["buyer-1", "RESERVATION_CONFIRMED"], ["seller-1", "NEW_RESERVATION"]]);
});

test("a failed notification does not undo the reservation", async () => {
  const { service } = reservationsService({ notify: async () => { throw new Error("push is down"); } });
  assert.equal((await service.createReservation({ listingId: "listing-1", quantity: 1 }, customer)).id, "reservation-1");
});

test("a pickup code that is already used is replaced and tried again", async () => {
  let attempts = 0;
  const create = ({ data }) => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error("duplicate"), { code: "P2002", meta: { target: ["pickup_code"] } });
    return { id: "reservation-1", ...data };
  };
  const { service } = reservationsService({ answers: { "reservation.create": create } });
  await service.createReservation({ listingId: "listing-1", quantity: 1 }, customer);
  assert.equal(attempts, 2);
});

test("after 3 used codes the buyer is asked to try again", async () => {
  const create = () => {
    throw Object.assign(new Error("duplicate"), { code: "P2002", meta: { target: "reservations_pickup_code_key" } });
  };
  const { service, prisma } = reservationsService({ answers: { "reservation.create": create } });
  await assert.rejects(service.createReservation({ listingId: "listing-1", quantity: 1 }, customer), { code: "PICKUP_CODE_GENERATION_FAILED" });
  assert.equal(prisma.callsTo("reservation.create").length, 3);
});

test("two reservations at the same moment for the same food are stopped", async () => {
  const create = () => {
    throw Object.assign(new Error("duplicate"), { code: "P2002", meta: { target: ["listing_id", "buyer_id"] } });
  };
  const { service } = reservationsService({ answers: { "reservation.create": create } });
  await assert.rejects(service.createReservation({ listingId: "listing-1", quantity: 1 }, customer), { code: "ACTIVE_RESERVATION_EXISTS" });
});

test("listing prices with cents are multiplied correctly", async () => {
  const { service, prisma } = reservationsService({ food: listing({ price: decimal(150.5) }) });
  await service.createReservation({ listingId: "listing-1", quantity: 2 }, customer);
  assert.equal(prisma.callsTo("reservation.create")[0].data.totalPrice.value, 301);
});
