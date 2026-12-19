import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const shop = {
  id: "business-1",
  name: "Green Leaf Cafe",
  type: "CAFE",
  status: "ACTIVE",
  registrationNo: "PV-1234",
  description: null,
  contactNo: "0771234567",
  email: "owner@example.com",
  logoUrl: null,
  addressLine: "12 Main Street",
  city: "Kandy",
  district: null,
  latitude: 7.29,
  longitude: 80.63,
};

function publicShop(row, avg = 3.96) {
  const prisma = fakePrisma({ "business.findFirst": row, "review.aggregate": { _avg: { rating: avg }, _count: { _all: avg === null ? 0 : 25 } } });
  const service = loadModule(new URL("../businesses.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
  });
  return { prisma, result: service.getPublicBusiness("business-1") };
}

test("only approved shops can be viewed by the public", async () => {
  const { prisma, result } = publicShop(shop);
  await result;
  assert.deepEqual(prisma.callsTo("business.findFirst")[0].where, { id: "business-1", status: "ACTIVE" });
  await assert.rejects(publicShop(null).result, { status: 404, code: "BUSINESS_NOT_FOUND" });
});

test("private details are not shown to the public", async () => {
  const details = await publicShop(shop).result;
  for (const field of ["email", "registrationNo", "status", "stats"]) assert.equal(field in details, false, field);
  assert.equal(details.contactNo, "0771234567");
});

test("the rating is rounded to one decimal", async () => {
  const details = await publicShop(shop).result;
  assert.equal(details.averageRating, 4);
  assert.equal(details.reviewCount, 25);
});

test("a shop without reviews has no rating", async () => {
  const details = await publicShop(shop, null).result;
  assert.equal(details.averageRating, null);
  assert.equal(details.reviewCount, 0);
});
