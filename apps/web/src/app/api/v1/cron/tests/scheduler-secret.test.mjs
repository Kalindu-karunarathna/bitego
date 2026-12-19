import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { loadModule } from "../../../../../server/tests/fake-database.mjs";

mock.method(console, "error", () => {});

const nextServer = {
  NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) },
  connection: async () => {},
};
const http = loadModule(new URL("../../../../../lib/http.ts", import.meta.url), { "next/server": nextServer });

function job(name, file, runner) {
  const runs = [];
  const route = loadModule(new URL(`../${name}/route.ts`, import.meta.url), {
    "next/server": nextServer,
    "@/lib/http": http,
    [`@/server/modules/jobs/${file}`]: { [runner]: async () => (runs.push(1), { done: true }) },
  });
  return { route, runs };
}

const jobs = [
  ["expire", "expiry.job", "runExpiryJob"],
  ["remind", "reminder.job", "runReminderJob"],
  ["cleanup-images", "image-cleanup.job", "runImageCleanupJob"],
];
const request = (headers = {}) => ({ headers: new Headers(headers) });

test.afterEach(() => delete process.env.CRON_SECRET);

for (const [name, file, runner] of jobs) {
  test(`${name}: runs with the right secret`, async () => {
    process.env.CRON_SECRET = "s3cret";
    const { route, runs } = job(name, file, runner);
    assert.deepEqual(await route.GET(request({ authorization: "Bearer s3cret" })), { status: 200, body: { data: { done: true } } });
    assert.equal((await route.POST(request({ "x-cron-secret": "s3cret" }))).status, 200);
    assert.equal(runs.length, 2);
  });

  test(`${name}: refuses a wrong or missing secret`, async () => {
    process.env.CRON_SECRET = "s3cret";
    const { route, runs } = job(name, file, runner);
    for (const headers of [{}, { authorization: "Bearer wrong" }, { authorization: "s3cret" }, { "x-cron-secret": "wrong" }]) {
      const response = await route.GET(request(headers));
      assert.equal(response.status, 401, JSON.stringify(headers));
      assert.equal(response.body.error.code, "UNAUTHORIZED");
    }
    assert.equal(runs.length, 0);
  });

  test(`${name}: stays off when no secret is set`, async () => {
    process.env.CRON_SECRET = "   ";
    const { route, runs } = job(name, file, runner);
    const response = await route.GET(request({ authorization: "Bearer    " }));
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, "CRON_NOT_CONFIGURED");
    assert.equal(runs.length, 0);
  });
}
