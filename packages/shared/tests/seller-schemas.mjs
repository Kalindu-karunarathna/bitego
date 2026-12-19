import { readFileSync } from "node:fs";
import ts from "typescript";
import * as zod from "zod";

// Loads the seller validation rules from the TypeScript source, with helpers for the tests.
function load(path, imports) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, (id) => imports[id]);
  return module.exports;
}

export const schemas = load("../src/seller.ts", { zod, "./constants": load("../src/constants.ts", {}) });

export const listing = {
  categoryId: "7b0c2f9e-3d41-4c58-9a67-1e2f3a4b5c6d",
  title: "Rice and curry",
  quantityTotal: 10,
  unit: "PORTION",
  originalPrice: 500,
  price: 200,
  pickupStart: "2026-12-17T12:00:00Z",
  pickupEnd: "2026-12-17T14:00:00Z",
  audience: "EVERYONE",
};

// The error messages for one value, as { field: message }. Empty when the value is valid.
export function errorsOf(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
}

export const listingErrors = (changes) => errorsOf(schemas.createListingSchema, { ...listing, ...changes });
