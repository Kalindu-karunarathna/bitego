import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../tests/fake-database.mjs";

const profile = (changes = {}) => ({ id: "user-1", role: "CUSTOMER", status: "ACTIVE", business: null, ...changes });

function auth({ found = profile(), tokenOk = true } = {}) {
  const checked = [];
  const prisma = fakePrisma({ "user.findUnique": found });
  const supabase = {
    auth: {
      getUser: async (token) => {
        checked.push(token);
        return tokenOk ? { data: { user: { id: "user-1" } }, error: null } : { data: { user: null }, error: new Error("bad token") };
      },
    },
  };
  const service = loadModule(new URL("../auth.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/lib/supabase": { supabaseAdmin: () => supabase },
  });
  return { service, checked };
}
const request = (authorization) => ({ headers: new Headers(authorization ? { authorization } : {}) });

test("a request without a login token is refused", async () => {
  const { service, checked } = auth();
  for (const header of [undefined, "Basic abc", "Bearer   "]) {
    await assert.rejects(service.requireUser(request(header)), { status: 401, code: "UNAUTHENTICATED" }, String(header));
  }
  assert.equal(checked.length, 0);
});

test("an expired or fake token is refused", async () => {
  await assert.rejects(auth({ tokenOk: false }).service.requireUser(request("Bearer fake")), { status: 401, message: "Invalid or expired access token" });
});

test("a valid token gives the user and their shop", async () => {
  const shop = { id: "shop-1", status: "ACTIVE" };
  const { service, checked } = auth({ found: profile({ role: "BUSINESS", business: shop }) });
  const ctx = await service.requireUser(request("Bearer good-token"));
  assert.deepEqual(checked, ["good-token"]);
  assert.equal(ctx.user.id, "user-1");
  assert.equal("business" in ctx.user, false);
  assert.deepEqual(ctx.business, shop);
});

test("a login without a BiteGo profile is refused", async () => {
  await assert.rejects(auth({ found: null }).service.requireUser(request("Bearer t")), { status: 403, code: "PROFILE_NOT_FOUND" });
});

test("blocked and inactive accounts are refused", async () => {
  for (const status of ["BLOCKED", "INACTIVE"]) {
    await assert.rejects(auth({ found: profile({ status }) }).service.requireUser(request("Bearer t")), { code: "ACCOUNT_DISABLED" }, status);
  }
});

test("each page is open only to the right roles", async () => {
  const { service } = auth();
  assert.equal((await service.requireRole(request("Bearer t"), "CUSTOMER", "BUSINESS")).user.role, "CUSTOMER");
  await assert.rejects(service.requireRole(request("Bearer t"), "ADMIN"), { status: 403, code: "FORBIDDEN" });
});

test("selling needs a business that an admin approved", async () => {
  const pending = auth({ found: profile({ role: "BUSINESS", business: { status: "PENDING" } }) });
  await assert.rejects(pending.service.requireApprovedBusiness(request("Bearer t")), { code: "BUSINESS_NOT_APPROVED" });
  const approved = auth({ found: profile({ role: "BUSINESS", business: { status: "ACTIVE" } }) });
  assert.equal((await approved.service.requireApprovedBusiness(request("Bearer t"))).business.status, "ACTIVE");
});
