import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, businessBuyer, customer, listing, reservationsService } from "./reservations-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const reserve = (buyer, options) => reservationsService(options).service.createReservation({ listingId: "listing-1", quantity: 1 }, buyer);

test("a seller cannot reserve their own food", async () => {
  await assert.rejects(reserve({ id: "seller-1", role: "CUSTOMER" }), { status: 403, code: "OWN_LISTING" });
});

test("a business must be approved before buying", async () => {
  await assert.rejects(reserve(businessBuyer, { buyerShop: { status: "PENDING" } }), { code: "BUSINESS_NOT_APPROVED" });
  await assert.rejects(reserve(businessBuyer, { buyerShop: null }), { code: "BUSINESS_NOT_APPROVED" });
});

test("businesses can only buy food from categories that are safe for businesses", async () => {
  const food = listing({ category: { b2bSuitability: "RESTRICTED", isActive: true } });
  await assert.rejects(reserve(businessBuyer, { food }), { code: "B2B_CATEGORY_RESTRICTED" });
  assert.equal((await reserve(customer, { food })).buyerId, "buyer-1");
});

test("each buyer can only reserve food meant for them", async () => {
  await assert.rejects(reserve(customer, { food: listing({ audience: "BUSINESSES_ONLY" }) }), { code: "AUDIENCE_RESTRICTED" });
  await assert.rejects(reserve(businessBuyer, { food: listing({ audience: "CUSTOMERS_ONLY" }) }), { code: "AUDIENCE_RESTRICTED" });
  assert.ok(await reserve(businessBuyer, { food: listing({ audience: "BUSINESSES_ONLY" }) }));
  assert.ok(await reserve(customer, { food: listing({ audience: "CUSTOMERS_ONLY" }) }));
});

test("food from a shop that is not active cannot be reserved", async () => {
  await assert.rejects(reserve(customer, { food: listing({ business: { ownerId: "seller-1", status: "SUSPENDED" } }) }), {
    code: "BUSINESS_INACTIVE",
  });
});

test("food that has ended or is no longer open cannot be reserved", async () => {
  await assert.rejects(reserve(customer, { food: listing({ pickupEnd: new Date(NOW) }) }), { code: "LISTING_UNAVAILABLE" });
  await assert.rejects(reserve(customer, { food: listing({ status: "CANCELLED" }) }), { code: "LISTING_UNAVAILABLE" });
  await assert.rejects(reserve(customer, { food: null }), { status: 404, code: "LISTING_NOT_FOUND" });
});

test("a buyer can have only one open reservation per listing", async () => {
  await assert.rejects(reserve(customer, { answers: { "reservation.findFirst": { id: "reservation-0" } } }), {
    code: "ACTIVE_RESERVATION_EXISTS",
  });
});
