import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { z } from "zod";

function compile(path) {
  return ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
}

function load(path, imports = {}, globals = {}) {
  const loadedModule = { exports: {} };
  vm.runInNewContext(compile(path), {
    module: loadedModule,
    exports: loadedModule.exports,
    Error,
    require: (id) => {
      assert.ok(id in imports, `Unexpected require: ${id}`);
      return imports[id];
    },
    ...globals,
  });
  return loadedModule.exports;
}

const shared = load("../../../../../packages/shared/src/reservations.ts", { zod: { z } });
const helpers = load("./mockCheckout.ts", {}, { crypto: globalThis.crypto });

const jsx = (type, props, key) => ({ type, props, key });
const runtime = { jsx, jsxs: jsx };
const native = {
  ActivityIndicator: "ActivityIndicator",
  Modal: "Modal",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (s) => s },
  Text: "Text",
  View: "View",
};

function findAll(tree, predicate, out = []) {
  if (!tree || typeof tree !== "object") return out;
  if (predicate(tree)) out.push(tree);
  for (const child of [tree.props?.children].flat(Infinity)) {
    findAll(child, predicate, out);
  }
  return out;
}

function textOf(tree) {
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  if (!tree || typeof tree !== "object") return "";
  return [tree.props?.children].flat(Infinity).map(textOf).join(" ");
}

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const LISTING_ID = "11111111-1111-4111-8111-111111111111";
const BUYER_ID = "44444444-4444-4444-8444-444444444444";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";
const RESERVATION_ID = "55555555-5555-4555-8555-555555555555";

function makeResponse(input, status) {
  const isFree = status === "NOT_REQUIRED";
  const linked = status === "SUCCEEDED" || status === "NOT_REQUIRED" || status === "REFUNDED";
  return {
    payment: {
      id: PAYMENT_ID,
      buyerId: BUYER_ID,
      listingId: input.listingId,
      reservationId: linked ? RESERVATION_ID : null,
      idempotencyKey: input.idempotencyKey,
      quantity: input.quantity,
      unitPrice: isFree ? "0.00" : "125.50",
      amount: isFree ? "0.00" : "251.00",
      currency: "LKR",
      isMock: true,
      simulation: input.simulation,
      status,
      createdAt: "2026-11-13T06:00:00.000Z",
      updatedAt: "2026-11-13T06:00:00.000Z",
    },
    replayed: false,
  };
}

function setupModal({
  target = {
    listingId: LISTING_ID,
    title: "Warm Bread Pack",
    shopName: "Sun Bakery",
    quantity: 2,
    unit: "PACK",
    unitPrice: 125.5,
  },
  submitCheckout,
} = {}) {
  const slots = [];
  const effectDeps = [];
  const cleanups = [];
  let index = 0;
  let tree = null;
  const submitted = [];
  const successes = [];
  let closed = 0;

  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], (v) => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }];
    },
    useRef(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useEffect(effect, deps) {
      const i = index++;
      const prev = effectDeps[i];
      const changed =
        !prev || !deps || deps.length !== prev.length || deps.some((d, j) => !Object.is(d, prev[j]));
      if (changed) {
        cleanups[i]?.();
        effectDeps[i] = deps;
        cleanups[i] = effect();
      }
    },
  };

  const { MockCheckoutModal } = load(
    "./MockCheckoutModal.tsx",
    {
      react,
      "react-native": native,
      "react/jsx-runtime": runtime,
      "@/api/reservations": {
        checkoutMockPayment: async () => {
          throw new Error("default client should not be called in unit test");
        },
      },
      "./mockCheckout": helpers,
    },
    { crypto: globalThis.crypto },
  );

  let currentProps = {
    visible: true,
    target,
    onClose: () => { closed++; },
    onSuccess: (res) => { successes.push(res); },
    submitCheckout: async (input) => {
      submitted.push(input);
      return submitCheckout ? submitCheckout(input) : makeResponse(input, "SUCCEEDED");
    },
  };

  function render(patch = {}) {
    currentProps = { ...currentProps, ...patch };
    index = 0;
    tree = MockCheckoutModal(currentProps);
    return tree;
  }

  async function settle() {
    for (let i = 0; i < 8; i++) await Promise.resolve();
    return render();
  }

  function pressButtonMatching(label) {
    const buttons = findAll(tree, (n) => n.type === "Pressable");
    const btn = buttons.find((b) => textOf(b).includes(label));
    assert.ok(btn, `Expected button containing "${label}"`);
    return btn.props.onPress();
  }

  render();

  return {
    render,
    settle,
    pressButtonMatching,
    submitted,
    successes,
    get closed() { return closed; },
    get tree() { return tree; },
    unmount() { cleanups.forEach((fn) => fn?.()); },
  };
}

test("generateIdempotencyKey produces valid UUIDs with and without crypto.randomUUID", () => {
  const nativeUuid = helpers.generateIdempotencyKey();
  assert.ok(shared.mockCheckoutSchema.shape.idempotencyKey.safeParse(nativeUuid).success);

  const fallbackHelpers = load("./mockCheckout.ts", {}, { crypto: undefined, Math });
  const fallbackUuid = fallbackHelpers.generateIdempotencyKey();
  assert.ok(shared.mockCheckoutSchema.shape.idempotencyKey.safeParse(fallbackUuid).success);
  assert.notEqual(nativeUuid, fallbackUuid);
});

test("getCheckoutKeyForAttempt reuses key on network retry and rotates after terminal failure or simulation switch", () => {
  let seq = 0;
  const nextKey = () => `00000000-0000-4000-8000-00000000000${++seq}`;

  const k1 = helpers.getCheckoutKeyForAttempt(null, null, "SUCCESS", null, nextKey);
  const retrySame = helpers.getCheckoutKeyForAttempt(k1, "SUCCESS", "SUCCESS", null, nextKey);
  assert.equal(retrySame, k1);

  const afterFailed = helpers.getCheckoutKeyForAttempt(k1, "SUCCESS", "SUCCESS", "FAILED", nextKey);
  assert.notEqual(afterFailed, k1);

  const switchSim = helpers.getCheckoutKeyForAttempt(k1, "SUCCESS", "FAILURE", null, nextKey);
  assert.notEqual(switchSim, k1);
});

test("opening and closing modal without submitting makes zero API calls", () => {
  const h = setupModal();
  assert.equal(h.submitted.length, 0);
  h.pressButtonMatching("Cancel & Go Back");
  assert.equal(h.closed, 1);
  assert.equal(h.submitted.length, 0);
  h.unmount();
});

test("free order shows only free confirm button (no FAILURE/CANCEL controls) and succeeds with NOT_REQUIRED", async () => {
  const h = setupModal({
    target: {
      listingId: LISTING_ID,
      title: "Free Surplus Buns",
      shopName: "Corner Cafe",
      quantity: 1,
      unit: "PACK",
      unitPrice: 0,
    },
    submitCheckout: async (input) => makeResponse(input, "NOT_REQUIRED"),
  });

  const allText = textOf(h.tree);
  assert.ok(allText.includes("Confirm Free Order"));
  assert.equal(allText.includes("Simulate Failure"), false);
  assert.equal(allText.includes("Simulate Cancel"), false);

  h.pressButtonMatching("Confirm Free Order");
  await h.settle();

  assert.equal(h.submitted.length, 1);
  assert.equal(h.submitted[0].simulation, "SUCCESS");
  assert.equal(h.successes.length, 1);
  assert.equal(h.successes[0].payment.status, "NOT_REQUIRED");
  h.unmount();
});

test("paid SUCCESS ignores rapid double taps and calls onSuccess once", async () => {
  const pending = deferred();
  const h = setupModal({
    submitCheckout: () => pending.promise,
  });

  h.pressButtonMatching("Simulate Success");
  h.pressButtonMatching("Simulate Success");
  h.render();

  assert.equal(h.submitted.length, 1);
  assert.ok(shared.mockCheckoutSchema.safeParse(h.submitted[0]).success);

  pending.resolve(makeResponse(h.submitted[0], "SUCCEEDED"));
  await h.settle();

  assert.equal(h.successes.length, 1);
  assert.equal(h.successes[0].payment.status, "SUCCEEDED");
  h.unmount();
});

test("simulated FAILURE does not trigger onSuccess and next retry uses a fresh idempotencyKey", async () => {
  const h = setupModal({
    submitCheckout: async (input) =>
      makeResponse(input, input.simulation === "FAILURE" ? "FAILED" : "SUCCEEDED"),
  });

  h.pressButtonMatching("Simulate Failure");
  await h.settle();

  assert.equal(h.submitted.length, 1);
  assert.equal(h.successes.length, 0);
  assert.ok(textOf(h.tree).includes("Payment Failed (Demo)"));

  h.pressButtonMatching("Simulate Success");
  await h.settle();

  assert.equal(h.submitted.length, 2);
  assert.notEqual(h.submitted[0].idempotencyKey, h.submitted[1].idempotencyKey);
  assert.equal(h.successes.length, 1);
  h.unmount();
});

test("network failure shows error banner and retrying same action reuses the exact same idempotencyKey", async () => {
  let attempt = 0;
  const h = setupModal({
    submitCheckout: async (input) => {
      attempt++;
      if (attempt === 1) throw new Error("Cannot reach the server.");
      return makeResponse(input, "SUCCEEDED");
    },
  });

  h.pressButtonMatching("Simulate Success");
  await h.settle();

  assert.equal(h.submitted.length, 1);
  assert.equal(h.successes.length, 0);
  assert.ok(textOf(h.tree).includes("Cannot reach the server."));

  h.pressButtonMatching("Simulate Success");
  await h.settle();

  assert.equal(h.submitted.length, 2);
  assert.equal(h.submitted[0].idempotencyKey, h.submitted[1].idempotencyKey);
  assert.equal(h.successes.length, 1);
  h.unmount();
});

test("getPaymentBadgeInfo formats demo paid, refunded, free, and legacy cash-on-pickup states", () => {
  assert.equal(
    helpers.getPaymentBadgeInfo({ status: "SUCCEEDED", amount: "251.00", currency: "LKR" }, 251).label,
    "Paid (Demo) • LKR 251.00",
  );
  assert.equal(
    helpers.getPaymentBadgeInfo({ status: "REFUNDED", amount: "251.00", currency: "LKR" }, 251).label,
    "Refunded (Demo) • LKR 251.00",
  );
  assert.equal(
    helpers.getPaymentBadgeInfo({ status: "NOT_REQUIRED", amount: "0.00", currency: "LKR" }, 0).label,
    "Free order",
  );
  assert.equal(
    helpers.getPaymentBadgeInfo(null, 250).label,
    "Cash on pickup",
  );
  assert.equal(
    helpers.getPaymentBadgeInfo(null, 0).label,
    "Free order",
  );
});

