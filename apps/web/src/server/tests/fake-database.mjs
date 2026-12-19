import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

// Helpers for testing server code without a real database, S3 or Supabase.

const nodeRequire = createRequire(import.meta.url);

// Same shape as ApiError in src/lib/http.ts.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Loads one TypeScript file. Every "@/..." import must be given in `imports`, so a test never
// reaches a real database by mistake. Packages such as zod and node:crypto load normally.
export function loadModule(url, imports = {}) {
  const source = readFileSync(url, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const require = (id) => {
    if (id in imports) return imports[id];
    if (id.startsWith("@/") || id.startsWith("@bitego/")) throw new Error(`The test did not give a stand-in for ${id}`);
    return nodeRequire(id);
  };
  const loaded = { exports: {} };
  new Function("module", "exports", "require", outputText)(loaded, loaded.exports, require);
  return loaded.exports;
}

const DEFAULTS = {
  updateMany: () => ({ count: 1 }),
  deleteMany: () => ({ count: 1 }),
  createMany: (args) => ({ count: args?.data?.length ?? 1 }),
  count: () => 0,
  create: (args) => ({ id: "new-id", ...args?.data }),
};

// A stand-in for the Prisma client. Answers are keyed by "model.method", for example
// "foodListing.findFirst", and can be a value or a function of the query.
// Every call is recorded, so a test can check what would have been written.
export function fakePrisma(answers = {}) {
  const calls = [];
  const model = (name) =>
    new Proxy(
      {},
      {
        get: (_, method) => async (args) => {
          const key = `${name}.${String(method)}`;
          calls.push({ key, args });
          const answer = key in answers ? answers[key] : DEFAULTS[method];
          return typeof answer === "function" ? answer(args) : answer;
        },
      },
    );
  const db = new Proxy(
    {},
    {
      get: (_, prop) => {
        if (prop === "calls") return calls;
        if (prop === "callsTo") return (key) => calls.filter((c) => c.key === key).map((c) => c.args);
        if (prop === "$transaction") return async (work) => (Array.isArray(work) ? Promise.all(work) : work(db));
        return model(prop);
      },
    },
  );
  return db;
}
