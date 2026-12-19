import { readFileSync } from "node:fs";
import ts from "typescript";
import * as zod from "zod";

// Loads the shared validation rules of every module from the TypeScript source.
function load(name, imports) {
  const source = readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = { exports: {} };
  new Function("module", "exports", "require", outputText)(loaded, loaded.exports, (id) => imports[id]);
  return loaded.exports;
}

const constants = load("constants", {});
const base = { zod, "./constants": constants, "./api-types": {} };

export const auth = load("auth", base);
export const admin = load("admin", base);
export const discovery = load("discovery", base);
export const reservations = load("reservations", base);
export const notifications = load("notifications", base);
export const preferences = load("preferences", base);

// The error messages for one value, as { field: message }. Empty when the value is valid.
export function errorsOf(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join(".") || "form", i.message]));
}

export const ID = "7b0c2f9e-3d41-4c58-9a67-1e2f3a4b5c6d";
