import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "../../features/listings/tests/load.mjs";

test.afterEach(() => mock.restoreAll());

function client({ session = "token-1", refreshed = "token-2" } = {}) {
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session: session && { access_token: session } }, error: null }),
      refreshSession: async () => ({ data: { session: refreshed && { access_token: refreshed } }, error: null }),
    },
  };
  return load(new URL("../client.ts", import.meta.url), {
    "@/lib/env": { env: { apiUrl: "https://api.test" } },
    "@/lib/supabase": { getSupabase: () => supabase },
  });
}
function server(...replies) {
  const sent = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url, ...init });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return { ok: reply.status < 400, status: reply.status, json: async () => (reply.body === undefined ? Promise.reject(new SyntaxError()) : reply.body) };
  });
  return sent;
}

test("requests go to our API with the login token", async () => {
  const sent = server({ status: 200, body: { data: { id: 1 } } });
  assert.deepEqual(await client().apiFetch("/seller/listings", { body: { a: 1 } }), { id: 1 });
  assert.equal(sent[0].url, "https://api.test/api/v1/seller/listings");
  assert.equal(sent[0].method, "POST");
  assert.equal(sent[0].headers.Authorization, "Bearer token-1");
  assert.equal(sent[0].body, '{"a":1}');
});

test("an expired login is refreshed once and the request is tried again", async () => {
  const sent = server({ status: 401, body: {} }, { status: 200, body: { data: "ok" } });
  assert.equal(await client().apiFetch("/me"), "ok");
  assert.deepEqual(sent.map((s) => s.headers.Authorization), ["Bearer token-1", "Bearer token-2"]);
});

test("without a session the user is asked to sign in again", async () => {
  const sent = server();
  await assert.rejects(client({ session: null }).apiFetch("/me"), { status: 401, code: "SESSION_EXPIRED" });
  assert.equal(sent.length, 0);
  server({ status: 401, body: {} });
  await assert.rejects(client({ refreshed: null }).apiFetch("/me"), { code: "SESSION_EXPIRED" });
});

test("server errors keep their code, message and details", async () => {
  server({ status: 409, body: { error: { code: "LISTING_CHANGED", message: "Try again", details: [1] } } });
  await assert.rejects(client().apiFetch("/x"), { status: 409, code: "LISTING_CHANGED", message: "Try again", details: [1] });
  server({ status: 500 });
  await assert.rejects(client().apiFetch("/x"), { code: "UNKNOWN_ERROR", message: "Request failed (500)" });
  server(new TypeError("offline"));
  await assert.rejects(client().apiFetch("/x"), { status: 0, code: "NETWORK_ERROR" });
});

test("public requests are sent without a login token", async () => {
  const sent = server({ status: 200, body: { data: [] } });
  await client({ session: null }).apiFetch("/categories", { auth: false });
  assert.equal(sent[0].headers.Authorization, undefined);
});

test("form errors keep the first message for each field", () => {
  const { toFieldErrors } = load(new URL("../../features/auth/formErrors.ts", import.meta.url));
  assert.deepEqual(toFieldErrors([
    { path: ["business", "name"], message: "Enter the name" },
    { path: ["business", "name"], message: "Too long" },
    { path: "email", message: "Invalid email" },
    { path: [], message: "Nothing to update" },
  ]), { "business.name": "Enter the name", email: "Invalid email", form: "Nothing to update" });
});

test("the saved login is split into small pieces on the phone", async () => {
  const store = new Map();
  const secureStore = {
    getItemAsync: async (k) => (store.has(k) ? store.get(k) : null),
    setItemAsync: async (k, v) => void store.set(k, v),
    deleteItemAsync: async (k) => void store.delete(k),
  };
  const { chunkedSecureStorage: storage } = load(new URL("../../lib/secureStorage.ts", import.meta.url), { "expo-secure-store": secureStore });
  const long = "x".repeat(4000);
  await storage.setItem("session", long);
  assert.equal(store.get("session.count"), "3");
  assert.equal(await storage.getItem("session"), long);
  await storage.setItem("session", "short");
  assert.equal(await storage.getItem("session"), "short");
  assert.equal(store.has("session.1"), false);
  store.set("session.count", "2");
  assert.equal(await storage.getItem("session"), null);
  await storage.removeItem("session");
  assert.equal(store.size, 0);
});

test("app settings report what is missing or wrong", () => {
  const saved = { ...process.env };
  try {
    Object.assign(process.env, { EXPO_PUBLIC_API_URL: "api.test/", EXPO_PUBLIC_SUPABASE_URL: "https://x.supabase.co/rest", EXPO_PUBLIC_SUPABASE_ANON_KEY: "" });
    const { env, configProblems } = load(new URL("../../lib/env.ts", import.meta.url));
    assert.equal(env.apiUrl, "api.test");
    assert.deepEqual(configProblems, [
      "EXPO_PUBLIC_SUPABASE_ANON_KEY is missing",
      "EXPO_PUBLIC_SUPABASE_URL must be only https://<project>.supabase.co (no path after it)",
      "EXPO_PUBLIC_API_URL must start with http:// or https://",
    ]);
    Object.assign(process.env, { EXPO_PUBLIC_API_URL: "http://192.168.1.5:3000//", EXPO_PUBLIC_SUPABASE_URL: "https://x.supabase.co", EXPO_PUBLIC_SUPABASE_ANON_KEY: "key" });
    const good = load(new URL("../../lib/env.ts", import.meta.url));
    assert.equal(good.env.apiUrl, "http://192.168.1.5:3000");
    assert.deepEqual(good.configProblems, []);
  } finally {
    process.env = saved;
  }
});
