import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

test.beforeEach(() => mock.method(console, "error", () => {}));
test.afterEach(() => mock.restoreAll());

const GOOD = "ExponentPushToken[aaaa]";
const OLD = "ExponentPushToken[bbbb]";

function push(answers = {}) {
  const prisma = fakePrisma({ "deviceToken.upsert": (args) => ({ id: "d1", ...args.create, lastSeenAt: args.create.lastSeenAt }), ...answers });
  const service = loadModule(new URL("../push.service.ts", import.meta.url), { "@/lib/prisma": { prisma } });
  return { service, prisma };
}

function expoAnswers(response) {
  const sent = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (response instanceof Error) throw response;
    return response;
  });
  return sent;
}

test("only Expo push tokens are accepted", () => {
  const { service } = push();
  for (const token of [GOOD, "ExpoPushToken[x]", "  ExponentPushToken[x]  ", "12345678-abcd-1234-abcd-1234567890ab"]) {
    assert.equal(service.isExpoPushToken(token), true, token);
  }
  for (const token of ["", "ExponentPushToken[x", "random-text", 42]) assert.equal(service.isExpoPushToken(token), false, String(token));
});

test("a phone that signs in again is moved to the new user", async () => {
  const { service, prisma } = push();
  await service.upsertDeviceToken("user-2", { token: ` ${GOOD} `, platform: "ANDROID" });
  const args = prisma.callsTo("deviceToken.upsert")[0];
  assert.deepEqual(args.where, { token: GOOD });
  assert.equal(args.update.userId, "user-2");
});

test("signing out removes only the user's own phone", async () => {
  const { service, prisma } = push({ "deviceToken.deleteMany": { count: 0 } });
  assert.deepEqual(await service.removeDeviceToken("user-1", { token: GOOD }), { removed: false });
  assert.deepEqual(prisma.callsTo("deviceToken.deleteMany")[0].where, { token: GOOD, userId: "user-1" });
});

test("a push message is sent to every valid phone of the user", async () => {
  const sent = expoAnswers({ ok: true, json: async () => ({ data: [{ status: "ok" }] }) });
  const { service } = push({ "deviceToken.findMany": [{ token: GOOD }, { token: "not-a-token" }] });
  const result = await service.sendPush("user-1", { title: "Reserved", body: "A buyer reserved food" });
  assert.deepEqual(result, { sent: 1, failed: 0, staleTokensRemoved: 0 });
  assert.equal(sent[0].url, "https://exp.host/--/api/v2/push/send");
  assert.deepEqual(sent[0].body.map((m) => [m.to, m.title, m.channelId, m.priority]), [[GOOD, "Reserved", "bitego_default", "high"]]);
});

test("phones where the app was removed are deleted", async () => {
  expoAnswers({ ok: true, json: async () => ({ data: [{ status: "ok" }, { status: "error", details: { error: "DeviceNotRegistered" } }] }) });
  const { service, prisma } = push({ "deviceToken.findMany": [{ token: GOOD }, { token: OLD }], "deviceToken.deleteMany": { count: 1 } });
  assert.deepEqual(await service.sendPush("user-1", { title: "t", body: "b" }), { sent: 1, failed: 1, staleTokensRemoved: 1 });
  assert.deepEqual(prisma.callsTo("deviceToken.deleteMany")[0].where, { token: { in: [OLD] } });
});

test("nothing is sent to a user without phones", async () => {
  const sent = expoAnswers({ ok: true });
  const { service } = push({ "deviceToken.findMany": [] });
  assert.deepEqual(await service.sendPush("user-1", { title: "t", body: "b" }), { sent: 0, failed: 0, staleTokensRemoved: 0 });
  assert.equal(sent.length, 0);
});

test("a push failure is reported but never thrown", async () => {
  expoAnswers({ ok: false, status: 500, text: async () => "server error" });
  const down = push({ "deviceToken.findMany": [{ token: GOOD }, { token: OLD }] });
  assert.deepEqual(await down.service.sendPush("user-1", { title: "t", body: "b" }), { sent: 0, failed: 2, staleTokensRemoved: 0 });
  globalThis.fetch.mock.restore();
  expoAnswers(new TypeError("no connection"));
  const offline = push({ "deviceToken.findMany": [{ token: GOOD }] });
  assert.deepEqual(await offline.service.sendPush("user-1", { title: "t", body: "b" }), { sent: 0, failed: 1, staleTokensRemoved: 0 });
});
