import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, loadModule } from "../../../tests/fake-database.mjs";
import { NOW, discoveryService, foodRow } from "./discovery-setup.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });
const activeShop = { "business.findUnique": { status: "ACTIVE", latitude: 7.29, longitude: 80.63 } };

async function search(role, filters = {}, answers = {}) {
  const setup = discoveryService({ "foodListing.findMany": [], ...activeShop, ...answers });
  await setup.service.discoverListings({ limit: 20, ...filters }, "user-1", role);
  return setup.query().where;
}

test("customers see listings for everyone and for customers", async () => {
  assert.deepEqual((await search("CUSTOMER")).audience, { in: ["EVERYONE", "CUSTOMERS_ONLY"] });
});

test("businesses see listings for everyone and for businesses", async () => {
  assert.deepEqual((await search("BUSINESS")).audience, { in: ["EVERYONE", "BUSINESSES_ONLY"] });
});

test("a buyer cannot use the filter to see listings meant for others", async () => {
  assert.deepEqual((await search("CUSTOMER", { audience: "BUSINESSES_ONLY" })).audience, { in: [] });
});

test("only open food from approved shops is shown, and never the buyer's own", async () => {
  const where = await search("CUSTOMER");
  assert.equal(where.status, "ACTIVE");
  assert.deepEqual(where.quantityAvailable, { gt: 0 });
  assert.deepEqual(where.pickupEnd, { gt: new Date(NOW) });
  assert.deepEqual(where.business, { is: { status: "ACTIVE", ownerId: { not: "user-1" } } });
  assert.deepEqual(where.category, { is: { isActive: true } });
});

test("the search text looks in the food name, description and shop name", async () => {
  const where = await search("CUSTOMER", { search: "rice", minPrice: 100, maxPrice: 300 });
  assert.equal(where.OR.length, 3);
  assert.deepEqual(where.OR[0], { title: { contains: "rice", mode: "insensitive" } });
  assert.deepEqual(where.price, { gte: 100, lte: 300 });
});

test("a business that is not approved cannot browse or open listings", async () => {
  const { service } = discoveryService({ "business.findUnique": { status: "PENDING" } });
  await assert.rejects(service.discoverListings({ limit: 20 }, "user-1", "BUSINESS"), { status: 403, code: "BUSINESS_NOT_APPROVED" });
  await assert.rejects(service.getListingDetail("listing-1", "user-1", "BUSINESS"), { code: "BUSINESS_NOT_APPROVED" });
});

test("a listing that is not available shows as not found", async () => {
  const { service } = discoveryService({ "foodListing.findFirst": null });
  await assert.rejects(service.getListingDetail("listing-1", "user-1", "CUSTOMER"), { status: 404, code: "LISTING_NOT_FOUND" });
});

test("listing details have prices as numbers", async () => {
  const { service } = discoveryService({ "foodListing.findFirst": foodRow("listing-1") });
  const listing = await service.getListingDetail("listing-1", "user-1", "CUSTOMER");
  assert.equal(listing.price, 200);
  assert.equal(listing.originalPrice, 500);
  assert.equal("distanceKm" in listing.business, false);
});

test("buying needs a customer account or an approved business", async () => {
  const signedIn = (role, business) => async (_req, ...roles) => {
    assert.deepEqual(roles, ["CUSTOMER", "BUSINESS"]);
    return { user: { id: "user-1", role }, business };
  };
  const access = (requireRole) =>
    loadModule(new URL("../../buyer/buyer-auth.ts", import.meta.url), {
      "@/lib/http": { ApiError },
      "@/server/middleware/auth": { requireRole },
    }).requireBuyer({});
  assert.equal((await access(signedIn("CUSTOMER", null))).user.role, "CUSTOMER");
  assert.equal((await access(signedIn("BUSINESS", { status: "ACTIVE" }))).user.role, "BUSINESS");
  await assert.rejects(access(signedIn("BUSINESS", { status: "PENDING" })), { code: "BUSINESS_NOT_APPROVED" });
  await assert.rejects(access(signedIn("BUSINESS", null)), { code: "BUSINESS_NOT_APPROVED" });
});
