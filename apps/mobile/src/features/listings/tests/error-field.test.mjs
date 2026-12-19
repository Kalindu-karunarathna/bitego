import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

class ApiRequestError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const { fieldForError } = load("../formParts.tsx", { "@/api/client": { ApiRequestError } });

test("server errors are shown next to the input they belong to", () => {
  const fields = {
    CATEGORY_NOT_B2B_SUITABLE: "categoryId",
    QUANTITY_BELOW_RESERVED: "quantityTotal",
    PICKUP_ALREADY_ENDED: "pickupEnd",
    PICKUP_WINDOW_LOCKED: "pickupEnd",
    INVALID_PRICE: "price",
  };
  for (const [code, field] of Object.entries(fields)) {
    assert.equal(fieldForError(new ApiRequestError(code)), field, code);
  }
});

test("other errors do not belong to an input", () => {
  assert.equal(fieldForError(new ApiRequestError("LISTING_CHANGED")), undefined);
  assert.equal(fieldForError(new Error("INVALID_PRICE")), undefined);
});
