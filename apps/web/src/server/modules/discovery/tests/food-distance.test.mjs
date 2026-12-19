import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NOW, discoveryService, foodRow } from "./discovery-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const kandy = { latitude: 7.2906, longitude: 80.6337 };
const colombo = { latitude: 6.9271, longitude: 79.8612 };
const near = foodRow("near");
const far = foodRow("far", { business: { ...near.business, id: "shop-2", ...kandy } });

test("each listing shows its distance from the buyer", async () => {
  const { service } = discoveryService({ "foodListing.findMany": [near, far] });
  const { items } = await service.discoverListings({ limit: 20, ...colombo }, "user-1", "CUSTOMER");
  assert.equal(items[0].business.distanceKm, 0);
  assert.ok(items[1].business.distanceKm > 93 && items[1].business.distanceKm < 96, String(items[1].business.distanceKm));
});

test("the search radius leaves out shops that are too far", async () => {
  const { service } = discoveryService({ "foodListing.findMany": [near, far] });
  const { items } = await service.discoverListings({ limit: 20, radiusKm: 10, ...colombo }, "user-1", "CUSTOMER");
  assert.deepEqual(items.map((i) => i.id), ["near"]);
});

test("business buyers search from their own shop location", async () => {
  const { service } = discoveryService({
    "business.findUnique": { status: "ACTIVE", ...kandy },
    "foodListing.findMany": [near, far],
  });
  const { items } = await service.discoverListings({ limit: 20, radiusKm: 10, ...colombo }, "user-1", "BUSINESS");
  assert.deepEqual(items.map((i) => i.id), ["far"]);
});

test("a radius search without a location is refused", async () => {
  const { service } = discoveryService({ "foodListing.findMany": [near] });
  await assert.rejects(service.discoverListings({ limit: 20, radiusKm: 5 }, "user-1", "CUSTOMER"), { code: "LOCATION_REQUIRED" });
});

test("pages give a link to the next page only when there is more", async () => {
  const rows = [foodRow("a"), foodRow("b"), foodRow("c")];
  const { service, query } = discoveryService({ "foodListing.findMany": rows });
  const page = await service.discoverListings({ limit: 2 }, "user-1", "CUSTOMER");
  assert.equal(query().take, 3);
  assert.deepEqual(page.items.map((i) => i.id), ["a", "b"]);
  assert.equal(page.nextCursor, "b");
  const last = await discoveryService({ "foodListing.findMany": rows.slice(0, 2) }).service.discoverListings({ limit: 2 }, "user-1", "CUSTOMER");
  assert.equal(last.nextCursor, null);
});

test("the next page starts after the last listing seen", async () => {
  const { service, query } = discoveryService({ "foodListing.findMany": [] });
  await service.discoverListings({ limit: 2, cursor: "b" }, "user-1", "CUSTOMER");
  assert.deepEqual(query().cursor, { id: "b" });
  assert.equal(query().skip, 1);
});

test("radius results are paged after filtering, and a wrong page link is refused", async () => {
  const rows = [foodRow("a"), foodRow("b"), foodRow("c")];
  const { service } = discoveryService({ "foodListing.findMany": rows });
  const page = await service.discoverListings({ limit: 2, radiusKm: 5, cursor: "a", ...colombo }, "user-1", "CUSTOMER");
  assert.deepEqual(page.items.map((i) => i.id), ["b", "c"]);
  await assert.rejects(service.discoverListings({ limit: 2, radiusKm: 5, cursor: "zzz", ...colombo }, "user-1", "CUSTOMER"), {
    code: "INVALID_CURSOR",
  });
});
