import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { sellerApi } from "./seller-api-setup.mjs";

async function call(run) {
  const { api, requests } = sellerApi({ answer: [] });
  await run(api);
  return requests[0];
}

test("all orders are requested when no filter is chosen", async () => {
  assert.equal((await call((api) => api.fetchOrders())).path, "/seller/orders?status=ALL");
});

test("the status and listing filters are added to the request", async () => {
  const request = await call((api) => api.fetchOrders("CONFIRMED", "listing-1"));
  assert.equal(request.path, "/seller/orders?status=CONFIRMED&listingId=listing-1");
});

test("checking and confirming a pickup code send the code to the right place", async () => {
  assert.deepEqual(await call((api) => api.verifyPickupCode("AB12CD")), {
    path: "/seller/orders/verify",
    method: "POST",
    body: { code: "AB12CD" },
  });
  assert.equal((await call((api) => api.confirmPickup("AB12CD"))).path, "/seller/orders/confirm-pickup");
});

test("the activity screen asks for the chosen period", async () => {
  assert.equal((await call((api) => api.fetchActivity("WEEK"))).path, "/seller/activity?period=WEEK");
});

test("categories can be loaded without signing in", async () => {
  assert.deepEqual(await call((api) => api.fetchCategories()), { path: "/categories", auth: false });
});
