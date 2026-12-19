import { readFileSync } from "node:fs";
import ts from "typescript";

// Loads one TypeScript file for a test. Images and phone components are replaced with empty stand-ins.
const standIn = new Proxy(function () {}, { get: () => standIn, apply: () => ({}) });

export function load(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  const require = (id) => (id in imports ? imports[id] : standIn);
  new Function("module", "exports", "require", outputText)(module, module.exports, require);
  return module.exports;
}
