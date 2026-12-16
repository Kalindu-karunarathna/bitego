
import { z } from "zod";

// Create a reservation.
// The backend determines buyerId, price, status and pickupCode.
export const createReservationSchema = z.object({
  listingId: z.uuid(),
  quantity: z.number().int().positive(),
});

// Cancel an existing reservation.
export const cancelReservationSchema = z.object({
  reason: z.string().trim().max(250).optional(),
});

// Seller uses the pickup code to confirm collection.
export const verifyPickupSchema = z.object({
  pickupCode: z
    .string()
    .trim()
    .min(4)
    .max(12)
    .regex(/^[A-Za-z0-9]+$/, "Pickup code must contain only letters and numbers"),
});

// TypeScript types inferred from the validation schemas.
export type CreateReservationInput = z.infer<
  typeof createReservationSchema
>;

export type CancelReservationInput = z.infer<
  typeof cancelReservationSchema
>;

export type VerifyPickupInput = z.infer<
  typeof verifyPickupSchema
>;

// Create a review after successful food pickup.
export const createReviewSchema = z.object({
  reservationId: z.uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

export type CreateReviewInput = z.infer<
  typeof createReviewSchema
>;

// Section 1 contract for POST /api/v1/reservations/checkout (implemented in Section 2).
export const MOCK_PAYMENT_SIMULATIONS = ["SUCCESS", "FAILURE", "CANCEL"] as const;
export const MOCK_PAYMENT_STATUSES = [
  "SUCCEEDED", "FAILED", "CANCELLED", "NOT_REQUIRED", "REFUNDED",
] as const;
export type MockPaymentSimulation = (typeof MOCK_PAYMENT_SIMULATIONS)[number];
export type MockPaymentStatus = (typeof MOCK_PAYMENT_STATUSES)[number];

export const mockCheckoutSchema = z.object({
  listingId: z.uuid(),
  quantity: z.number().int().positive().max(2147483647),
  // Keep this key across network retries; generate a new one for a new attempt.
  idempotencyKey: z.uuid(),
  simulation: z.enum(MOCK_PAYMENT_SIMULATIONS),
}).strict(); // No client-supplied buyer, amount, currency, status, or card details.
export type MockCheckoutInput = z.infer<typeof mockCheckoutSchema>;

// Decimal(10,2) as a canonical JSON string; avoid floating-point money conversion.
export const mockPaymentMoneySchema = z.string().regex(
  /^(0|[1-9]\d{0,7})\.\d{2}$/,
  "Use a nonnegative amount with two decimal places",
);

export const mockPaymentSchema = z.object({
  id: z.uuid(),
  buyerId: z.uuid(),
  listingId: z.uuid(),
  reservationId: z.uuid().nullable(),
  idempotencyKey: z.uuid(),
  quantity: z.number().int().positive().max(2147483647),
  unitPrice: mockPaymentMoneySchema,
  amount: mockPaymentMoneySchema,
  currency: z.literal("LKR"),
  isMock: z.literal(true),
  simulation: z.enum(MOCK_PAYMENT_SIMULATIONS),
  status: z.enum(MOCK_PAYMENT_STATUSES),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict().superRefine((payment, ctx) => {
  const issue = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  // Refinements also run for some invalid fields, so parse only validated money strings.
  if (
    mockPaymentMoneySchema.safeParse(payment.amount).success &&
    mockPaymentMoneySchema.safeParse(payment.unitPrice).success &&
    Number.isSafeInteger(payment.quantity)
  ) {
    const amount = BigInt(payment.amount.replace(".", ""));
    const unitPrice = BigInt(payment.unitPrice.replace(".", ""));
    if (amount !== unitPrice * BigInt(payment.quantity)) {
      issue("amount", "Amount must equal unit price times quantity");
    }
    if ((payment.status === "NOT_REQUIRED") !== (amount === BigInt(0))) {
      issue("status", "Only free orders have NOT_REQUIRED status");
    }
  }
  const linked = ["SUCCEEDED", "NOT_REQUIRED", "REFUNDED"].includes(payment.status);
  if (linked !== (payment.reservationId !== null)) {
    issue("reservationId", "Reservation reference does not match payment status");
  }
  const expected = payment.status === "FAILED" ? "FAILURE"
    : payment.status === "CANCELLED" ? "CANCEL" : "SUCCESS";
  if (payment.simulation !== expected) {
    issue("simulation", "Simulation does not match payment status");
  }
});
export type MockPaymentItem = z.infer<typeof mockPaymentSchema>;

// Inside the existing API { data } envelope. The linked reservation is read separately.
export const mockCheckoutResponseSchema = z.object({
  payment: mockPaymentSchema,
  replayed: z.boolean(),
}).strict();
export type MockCheckoutResponse = z.infer<typeof mockCheckoutResponseSchema>;
