import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const shop = {
  id: "business-1",
  name: "Green Leaf Cafe",
  type: "CAFE",
  status: "ACTIVE",
  registrationNo: "PV-1234",
  description: "Fresh food",
  contactNo: "0771234567",
  email: "shop@example.com",
  logoUrl: null,
  addressLine: "12 Main Street",
  city: "Kandy",
  district: "Kandy",
  latitude: 7.29,
  longitude: 80.63,
};

function update(input, { rating = 4.25, rescued = 12 } = {}) {
  const prisma = fakePrisma({
    "business.update": ({ data }) => ({ ...shop, ...data }),
    "review.aggregate": { _avg: { rating }, _count: { _all: 4 } },
    "foodListing.count": 3,
    "reservation.aggregate": { _sum: { quantity: rescued } },
  });
  const service = loadModule(new URL("../businesses.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
  });
  return { prisma, result: service.updateMyBusiness("business-1", "user-1", input) };
}

test("the changed shop details are saved", async () => {
  const { prisma, result } = update({ name: "Green Leaf", city: "Colombo" });
  const saved = await result;
  assert.equal(saved.name, "Green Leaf");
  assert.deepEqual(prisma.callsTo("business.update")[0].where, { id: "business-1" });
});

test("empty description and district are saved as empty, not as blank text", async () => {
  const { prisma, result } = update({ description: "", district: "" });
  await result;
  const { data } = prisma.callsTo("business.update")[0];
  assert.equal(data.description, null);
  assert.equal(data.district, null);
});

test("fields that were not sent are left unchanged", async () => {
  const { prisma, result } = update({ city: "Galle" });
  await result;
  const { data } = prisma.callsTo("business.update")[0];
  assert.equal(data.description, undefined);
  assert.equal(data.district, undefined);
});

test("the audit log records which fields changed", async () => {
  const { prisma, result } = update({ name: "Green Leaf", contactNo: "0711234567" });
  await result;
  const { data } = prisma.callsTo("auditLog.create")[0];
  assert.equal(data.action, "BUSINESS_PROFILE_UPDATED");
  assert.deepEqual(data.metadata, { fields: ["name", "contactNo"] });
});

test("the shop stats are included with a rounded rating", async () => {
  assert.deepEqual((await update({ city: "Galle" }).result).stats, { activeListings: 3, itemsRescued: 12, averageRating: 4.3, reviewCount: 4 });
  const stats = (await update({ city: "Galle" }, { rating: null, rescued: null }).result).stats;
  assert.equal(stats.itemsRescued, 0);
  assert.equal(stats.averageRating, null);
});
