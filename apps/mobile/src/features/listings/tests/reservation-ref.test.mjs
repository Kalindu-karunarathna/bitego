import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { initials, reservationRef } = load("../design.ts");

test("the reservation number uses the first 8 characters of the id", () => {
  assert.equal(reservationRef("1f3a9c2d-5b6e-4f70-8a91-b2c3d4e5f607"), "BG-1F3A9C2D");
});

test("buyer initials use the first two names", () => {
  assert.equal(initials("nimal perera"), "NP");
  assert.equal(initials("  Nimal   Kumara Perera "), "NK");
  assert.equal(initials("Nimal"), "N");
});

test("an empty name is shown as a question mark", () => {
  assert.equal(initials("   "), "?");
});
