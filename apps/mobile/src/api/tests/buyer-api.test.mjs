import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../../features/listings/tests/load.mjs";

function buyerApi(answer = {}) {
  const requests = [];
  const client = { "@/api/client": { apiFetch: async (path, options) => (requests.push({ path, ...options }), answer) } };
  return {
    requests,
    discover: load(new URL("../../features/discover/discoverApi.ts", import.meta.url), client),
    reservations: load(new URL("../reservations.ts", import.meta.url), client),
    reviews: load(new URL("../reviews.ts", import.meta.url), client),
  };
}

test("the food search sends only the filters that were chosen", async () => {
  const api = buyerApi();
  await api.discover.fetchDiscoverListings({ search: "  rice  ", minPrice: 0, radiusKm: 5, latitude: 6.9, longitude: 79.8 });
  await api.discover.fetchDiscoverListings({ search: "   " });
  assert.equal(api.requests[0].path, "/listings?search=rice&minPrice=0&latitude=6.9&longitude=79.8&radiusKm=5&limit=20");
  assert.equal(api.requests[1].path, "/listings?limit=20");
});

test("listing and reservation ids are made safe for the web address", async () => {
  const api = buyerApi();
  await api.discover.fetchListingDetail("a/b");
  await api.reservations.cancelBuyerReservation("c?d");
  assert.equal(api.requests[0].path, "/listings/a%2Fb");
  assert.equal(api.requests[1].path, "/reservations/c%3Fd");
});

test("reserving sends the listing and the quantity", async () => {
  const api = buyerApi();
  await api.reservations.createBuyerReservation("listing-1", 2);
  assert.deepEqual(api.requests[0], { path: "/reservations", method: "POST", body: { listingId: "listing-1", quantity: 2 } });
});

test("cancelling sends the reason only when there is one", async () => {
  const api = buyerApi();
  await api.reservations.cancelBuyerReservation("r1", "Plans changed");
  await api.reservations.cancelBuyerReservation("r1");
  assert.deepEqual(api.requests.map((r) => [r.method, r.body]), [["PATCH", { reason: "Plans changed" }], ["PATCH", {}]]);
});

test("a review comment is trimmed and left out when empty", async () => {
  const api = buyerApi();
  await api.reviews.createBuyerReview({ reservationId: "r1", rating: 5, comment: "  Good  " });
  await api.reviews.createBuyerReview({ reservationId: "r1", rating: 4, comment: "  " });
  assert.deepEqual(api.requests.map((r) => r.body), [{ reservationId: "r1", rating: 5, comment: "Good" }, { reservationId: "r1", rating: 4 }]);
});

test("the app reads the list of reviewed reservations", async () => {
  const api = buyerApi({ reservationIds: ["r1", "r2"] });
  assert.deepEqual(await api.reviews.getBuyerReviewedReservationIds(), ["r1", "r2"]);
});
