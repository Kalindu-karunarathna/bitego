import type { MockPaymentSimulation, MockPaymentStatus } from "@bitego/shared";

// Owner: Sachira. Pure helpers for Section 3 demo mock checkout retry keys and display formatting.

/** Generates an RFC 4122 v4 UUID suitable for mockCheckoutSchema.idempotencyKey. */
export function generateIdempotencyKey(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === "function") {
    return randomUUID.call(globalThis.crypto);
  }

  // Fallback for React Native / Hermes runtimes without crypto.randomUUID.
  const bytes = new Uint8Array(16);
  const getRandomValues = globalThis.crypto?.getRandomValues;
  if (typeof getRandomValues === "function") {
    getRandomValues.call(globalThis.crypto, bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Resolves the idempotency key for a checkout submission:
 * - Reuses the existing key when retrying the exact same simulation after a network/unknown error.
 * - Generates a fresh key for a new attempt after a recorded FAILED/CANCELLED outcome or when switching simulations.
 */
export function getCheckoutKeyForAttempt(
  currentKey: string | null,
  currentSimulation: MockPaymentSimulation | null,
  nextSimulation: MockPaymentSimulation,
  lastTerminalStatus: MockPaymentStatus | null,
  createKey: () => string = generateIdempotencyKey,
): string {
  if (
    currentKey &&
    currentSimulation === nextSimulation &&
    lastTerminalStatus === null
  ) {
    return currentKey;
  }
  return createKey();
}

export function isCheckoutSuccessful(status: MockPaymentStatus): boolean {
  return status === "SUCCEEDED" || status === "NOT_REQUIRED";
}

export function formatCheckoutAmount(value: number): string {
  if (value <= 0) return "FREE";
  return `LKR ${value.toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export type PaymentBadgeInfo = {
  label: string;
  backgroundColor: string;
  textColor: string;
};

/**
 * Formats a reservation's payment state for history cards and pickup details.
 * Legacy reservations without a MockPayment row remain "Cash on pickup" (or "Free order").
 */
export function getPaymentBadgeInfo(
  mockPayment: { status: MockPaymentStatus; amount: string; currency: string } | null | undefined,
  totalPrice: string | number,
): PaymentBadgeInfo {
  if (!mockPayment) {
    if (Number(totalPrice) === 0) {
      return { label: "Free order", backgroundColor: "#EAF4E9", textColor: "#267A43" };
    }
    return { label: "Cash on pickup", backgroundColor: "#F3EFEA", textColor: "#6B625C" };
  }

  switch (mockPayment.status) {
    case "SUCCEEDED":
      return {
        label: `Paid (Demo) • ${mockPayment.currency} ${mockPayment.amount}`,
        backgroundColor: "#E8F5E9",
        textColor: "#267A43",
      };
    case "REFUNDED":
      return {
        label: `Refunded (Demo) • ${mockPayment.currency} ${mockPayment.amount}`,
        backgroundColor: "#E8F0FE",
        textColor: "#1D4ED8",
      };
    case "NOT_REQUIRED":
      return { label: "Free order", backgroundColor: "#EAF4E9", textColor: "#267A43" };
    case "FAILED":
      return { label: "Payment failed (Demo)", backgroundColor: "#FBE9E7", textColor: "#C43D32" };
    case "CANCELLED":
      return { label: "Payment cancelled (Demo)", backgroundColor: "#FFF8E1", textColor: "#7A5200" };
  }
}

