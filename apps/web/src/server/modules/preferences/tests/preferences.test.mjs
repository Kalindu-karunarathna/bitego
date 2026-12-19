import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const NOW = Date.UTC(2026, 11, 17, 6, 0);
mock.timers.enable({ apis: ["Date"], now: NOW });

function preferences(answers = {}) {
  const prisma = fakePrisma({
    "userPreference.upsert": (args) => ({ ...args.create, locationUpdatedAt: args.create.locationUpdatedAt, preferredCategories: [] }),
    ...answers,
  });
  const service = loadModule(new URL("../preferences.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { service, prisma, saved: () => prisma.callsTo("userPreference.upsert")[0] };
}

test("a user without saved settings gets the defaults", async () => {
  const { service } = preferences({ "userPreference.findUnique": null });
  assert.deepEqual(await service.getPreferences("user-1"), {
    notifyRadiusKm: 3,
    notificationsEnabled: true,
    approxLatitude: null,
    approxLongitude: null,
    locationUpdatedAt: null,
    preferredCategories: [],
  });
});

test("the location is rounded to about 1 km before it is saved", async () => {
  const { service, saved } = preferences();
  await service.updatePreferences("user-1", { approxLatitude: 6.927149, approxLongitude: 79.861244 });
  const { update } = saved();
  assert.equal(update.approxLatitude, 6.93);
  assert.equal(update.approxLongitude, 79.86);
  assert.deepEqual(update.locationUpdatedAt, new Date(NOW));
});

test("sending null removes the saved location", async () => {
  const { service, saved } = preferences();
  await service.updatePreferences("user-1", { approxLatitude: null });
  const { update } = saved();
  assert.equal(update.approxLatitude, null);
  assert.equal(update.approxLongitude, null);
  assert.equal(update.locationUpdatedAt, null);
});

test("only the settings that were sent are changed", async () => {
  const { service, saved } = preferences();
  await service.updatePreferences("user-1", { notificationsEnabled: false });
  assert.deepEqual(saved().update, { notificationsEnabled: false });
});

test("repeated categories are saved once, and unknown ones are refused", async () => {
  const ok = preferences({ "category.count": 2 });
  await ok.service.updatePreferences("user-1", { preferredCategoryIds: ["a", "b", "a"] });
  assert.deepEqual(ok.saved().update.preferredCategories, { set: [{ id: "a" }, { id: "b" }] });
  const missing = preferences({ "category.count": 1 });
  await assert.rejects(missing.service.updatePreferences("user-1", { preferredCategoryIds: ["a", "b"] }), { status: 404, code: "CATEGORY_NOT_FOUND" });
});

test("first-time settings start from the defaults", async () => {
  const { service, saved } = preferences();
  await service.updatePreferences("user-1", { notifyRadiusKm: 10 });
  const { create } = saved();
  assert.equal(create.notifyRadiusKm, 10);
  assert.equal(create.notificationsEnabled, true);
  assert.equal(create.approxLatitude, null);
});
