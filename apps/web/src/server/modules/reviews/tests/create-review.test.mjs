import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const buyer = { id: "buyer-1", role: "CUSTOMER" };
const collected = { id: "reservation-1", buyerId: "buyer-1", status: "PICKED_UP", listing: { businessId: "shop-1" }, review: null };

function reviews(answers) {
  const prisma = fakePrisma({ "review.create": ({ data }) => ({ id: "review-1", ...data }), ...answers });
  const service = loadModule(new URL("../reviews.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { service, prisma };
}
const review = (row, input = {}) => reviews({ "reservation.findUnique": row }).service.createReview({ reservationId: "reservation-1", rating: 5, ...input }, buyer);

test("a buyer can review the shop after collecting the food", async () => {
  const saved = await review(collected, { rating: 4, comment: "  Tasty  " });
  assert.deepEqual(saved, { id: "review-1", reservationId: "reservation-1", reviewerId: "buyer-1", businessId: "shop-1", rating: 4, comment: "Tasty" });
});

test("an empty comment is saved as no comment", async () => {
  assert.equal((await review(collected, { comment: "   " })).comment, null);
});

test("the rating must be a whole number from 1 to 5", async () => {
  for (const rating of [0, 6, 3.5]) await assert.rejects(review(collected, { rating }), { status: 400, code: "INVALID_RATING" }, String(rating));
});

test("only the buyer's own collected reservations can be reviewed", async () => {
  await assert.rejects(review({ ...collected, buyerId: "buyer-9" }), { code: "RESERVATION_NOT_FOUND" });
  await assert.rejects(review({ ...collected, status: "CONFIRMED" }), { code: "RESERVATION_NOT_PICKED_UP" });
});

test("a reservation can be reviewed only once", async () => {
  await assert.rejects(review({ ...collected, review: { id: "review-0" } }), { code: "REVIEW_ALREADY_EXISTS" });
  const twice = reviews({
    "reservation.findUnique": collected,
    "review.create": () => {
      throw Object.assign(new Error("duplicate"), { code: "P2002" });
    },
  });
  await assert.rejects(twice.service.createReview({ reservationId: "reservation-1", rating: 5 }, buyer), { status: 409, code: "REVIEW_ALREADY_EXISTS" });
});

test("the app gets the list of reservations the buyer already reviewed", async () => {
  const { service, prisma } = reviews({ "review.findMany": [{ reservationId: "r1" }, { reservationId: "r2" }] });
  assert.deepEqual(await service.getBuyerReviewedReservationIds(buyer), ["r1", "r2"]);
  assert.deepEqual(prisma.callsTo("review.findMany")[0].where, { reviewerId: "buyer-1" });
});
