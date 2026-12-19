import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { z } from "zod";
import { loadModule } from "../../server/tests/fake-database.mjs";

mock.method(console, "error", () => {});

const nextServer = { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) } };
const http = loadModule(new URL("../http.ts", import.meta.url), { "next/server": nextServer });
const failWith = (error) => http.route(async () => { throw error; })({});

test("a success reply puts the result under data", () => {
  assert.deepEqual(http.ok({ id: 1 }), { status: 200, body: { data: { id: 1 } } });
  assert.equal(http.ok({}, 201).status, 201);
});

test("a planned error keeps its status, code and details", async () => {
  const reply = await failWith(new http.ApiError(409, "QUANTITY_BELOW_RESERVED", "Too low", { reserved: 4 }));
  assert.deepEqual(reply, { status: 409, body: { error: { code: "QUANTITY_BELOW_RESERVED", message: "Too low", details: { reserved: 4 } } } });
  assert.equal("details" in (await failWith(new http.ApiError(404, "NOT_FOUND", "Missing"))).body.error, false);
});

test("invalid input lists the problem for each field", async () => {
  const schema = z.object({ shop: z.object({ name: z.string().min(2, "Too short") }) });
  const reply = await failWith(schema.safeParse({ shop: { name: "A" } }).error);
  assert.equal(reply.status, 400);
  assert.equal(reply.body.error.code, "VALIDATION_ERROR");
  assert.deepEqual(reply.body.error.details, [{ path: "shop.name", message: "Too short" }]);
});

test("a duplicate record becomes a 409 reply", async () => {
  assert.deepEqual((await failWith(Object.assign(new Error("unique"), { code: "P2002" }))).body.error.code, "ALREADY_EXISTS");
});

test("unexpected errors never show their details to the user", async () => {
  const reply = await failWith(new Error("password=secret in connection string"));
  assert.deepEqual(reply, { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } } });
});

test("a request body that is not JSON is refused", async () => {
  const req = { json: async () => { throw new SyntaxError("bad json"); } };
  await assert.rejects(http.parseBody(req, z.object({})), { status: 400, code: "INVALID_JSON" });
  const valid = { json: async () => ({ name: "Bread" }) };
  assert.deepEqual(await http.parseBody(valid, z.object({ name: z.string() })), { name: "Bread" });
});
