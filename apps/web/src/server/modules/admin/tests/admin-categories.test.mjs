import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const categoryRow = (data) => ({ id: "c1", name: "Bread", description: null, b2bSuitability: "SUITABLE", isActive: true, _count: { listings: 3 }, ...data });

function categories(answers = {}) {
  const prisma = fakePrisma({
    "category.findFirst": null,
    "category.findUnique": { id: "c1" },
    "category.create": ({ data }) => categoryRow(data),
    "category.update": ({ data }) => categoryRow(data),
    ...answers,
  });
  const service = loadModule(new URL("../categories.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { service, prisma };
}

test("a new category is saved and written to the audit log", async () => {
  const { service, prisma } = categories();
  const created = await service.createCategory("admin-1", { name: "Bread", description: "", b2bSuitability: "SUITABLE" });
  assert.equal(created.listingCount, 3);
  assert.equal(prisma.callsTo("category.create")[0].data.description, null);
  assert.equal(prisma.callsTo("auditLog.create")[0].data.action, "CATEGORY_CREATED");
});

test("two categories cannot have the same name, in any letter case", async () => {
  const { service, prisma } = categories({ "category.findFirst": { id: "c2" } });
  await assert.rejects(service.createCategory("admin-1", { name: "bread", b2bSuitability: "SUITABLE" }), { status: 409, code: "NAME_TAKEN" });
  assert.deepEqual(prisma.callsTo("category.findFirst")[0].where.name, { equals: "bread", mode: "insensitive" });
});

test("renaming checks the name against the other categories only", async () => {
  const { service, prisma } = categories();
  await service.updateCategory("admin-1", "c1", { name: "Bakery" });
  assert.deepEqual(prisma.callsTo("category.findFirst")[0].where.id, { not: "c1" });
});

test("a category can be hidden without changing anything else", async () => {
  const { service, prisma } = categories();
  const hidden = await service.updateCategory("admin-1", "c1", { isActive: false });
  assert.equal(hidden.isActive, false);
  assert.deepEqual(prisma.callsTo("category.update")[0].data, { isActive: false });
  assert.equal(prisma.callsTo("category.findFirst").length, 0);
});

test("an unknown category is reported as not found", async () => {
  const { service } = categories({ "category.findUnique": null });
  await assert.rejects(service.updateCategory("admin-1", "c9", { isActive: false }), { status: 404, code: "CATEGORY_NOT_FOUND" });
});
