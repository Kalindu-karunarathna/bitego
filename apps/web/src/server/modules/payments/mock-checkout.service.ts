import { randomInt } from "node:crypto";
import {
  mockCheckoutResponseSchema,
  mockPaymentMoneySchema,
  type MockCheckoutInput,
  type MockCheckoutResponse,
  type MockPaymentItem,
  type MockPaymentStatus,
} from "@bitego/shared";
import type { MockPayment, User } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { notify } from "@/server/modules/notifications/notify";

// Owner: Sachira. Section 2 mock checkout service with idempotency,
// transactional stock/reservation/payment writes, and post-commit notifications.

export type CheckoutBuyer = Pick<User, "id" | "role">;

const MAX_PICKUP_CODE_ATTEMPTS = 3;

function generatePickupCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function getUniqueConstraintTarget(error: unknown): string {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== "P2002" ||
    !("meta" in error)
  ) {
    return "";
  }

  const meta = error.meta;
  if (typeof meta !== "object" || meta === null || !("target" in meta)) {
    return "";
  }

  const target = meta.target;
  return Array.isArray(target)
    ? target.join(",").toLowerCase()
    : typeof target === "string"
      ? target.toLowerCase()
      : "";
}

function isPickupCodeCollision(error: unknown): boolean {
  const target = getUniqueConstraintTarget(error);
  return target.includes("pickupcode") || target.includes("pickup_code");
}

function isActiveReservationConflict(error: unknown): boolean {
  const target = getUniqueConstraintTarget(error);
  return (
    target.includes("reservations_one_active_per_buyer_listing") ||
    (target.includes("listingid") && target.includes("buyerid")) ||
    (target.includes("listing_id") && target.includes("buyer_id"))
  );
}

function isIdempotencyConflict(error: unknown): boolean {
  const target = getUniqueConstraintTarget(error);
  return (
    target.includes("mock_payments_buyer_id_idempotency_key_key") ||
    target.includes("idempotencykey") ||
    target.includes("idempotency_key")
  );
}

function formatDecimal(value: { toFixed: (dp: number) => string } | string | number): string {
  if (typeof value === "object" && value !== null && typeof value.toFixed === "function") {
    return value.toFixed(2);
  }
  return Number(value).toFixed(2);
}

function serializeMockPayment(record: MockPayment): MockPaymentItem {
  const payload = {
    id: record.id,
    buyerId: record.buyerId,
    listingId: record.listingId,
    reservationId: record.reservationId,
    idempotencyKey: record.idempotencyKey,
    quantity: record.quantity,
    unitPrice: formatDecimal(record.unitPrice),
    amount: formatDecimal(record.amount),
    currency: record.currency.trim(),
    isMock: record.isMock,
    simulation: record.simulation,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };

  return mockCheckoutResponseSchema.shape.payment.parse(payload);
}

function resolveReplay(existing: MockPayment, input: MockCheckoutInput): MockCheckoutResponse {
  if (
    existing.listingId !== input.listingId ||
    existing.quantity !== input.quantity ||
    existing.simulation !== input.simulation
  ) {
    throw new ApiError(
      409,
      "IDEMPOTENCY_CONFLICT",
      "This retry key was already used for a different checkout request",
    );
  }

  return {
    payment: serializeMockPayment(existing),
    replayed: true,
  };
}

// Notification failures must never undo an already committed checkout.
async function notifySafely(input: Parameters<typeof notify>[0]): Promise<void> {
  try {
    await notify(input);
  } catch (error) {
    console.error("[mock-checkout] Notification failed:", error);
  }
}

type CheckoutTransactionResult = {
  payment: MockPayment;
  businessOwnerId: string | null;
};

async function runCheckoutAttempt(
  input: MockCheckoutInput,
  buyer: CheckoutBuyer,
): Promise<CheckoutTransactionResult> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();

    const listing = await tx.foodListing.findUnique({
      where: { id: input.listingId },
      include: {
        business: {
          select: {
            ownerId: true,
            status: true,
          },
        },
        category: {
          select: {
            b2bSuitability: true,
            isActive: true,
          },
        },
      },
    });

    if (!listing) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Food listing not found");
    }

    if (buyer.role === "BUSINESS") {
      const buyerBusiness = await tx.business.findUnique({
        where: { ownerId: buyer.id },
        select: { status: true },
      });

      if (buyerBusiness?.status !== "ACTIVE") {
        throw new ApiError(
          403,
          "BUSINESS_NOT_APPROVED",
          "Your business must be approved before buying food",
        );
      }

      if (!listing.category.isActive || listing.category.b2bSuitability !== "SUITABLE") {
        throw new ApiError(
          403,
          "B2B_CATEGORY_RESTRICTED",
          "This food category is not approved for business buyers",
        );
      }
    }

    if (listing.business.ownerId === buyer.id) {
      throw new ApiError(403, "OWN_LISTING", "You cannot reserve your own listing");
    }

    if (listing.business.status !== "ACTIVE") {
      throw new ApiError(409, "BUSINESS_INACTIVE", "This business is not currently active");
    }

    if (!listing.category.isActive) {
      throw new ApiError(409, "CATEGORY_INACTIVE", "This food category is no longer available");
    }

    if (listing.status !== "ACTIVE" || listing.pickupEnd <= now) {
      throw new ApiError(409, "LISTING_UNAVAILABLE", "This food listing is no longer available");
    }

    const audienceAllowed =
      listing.audience === "EVERYONE" ||
      (buyer.role === "CUSTOMER" && listing.audience === "CUSTOMERS_ONLY") ||
      (buyer.role === "BUSINESS" && listing.audience === "BUSINESSES_ONLY");

    if (!audienceAllowed) {
      throw new ApiError(403, "AUDIENCE_RESTRICTED", "You are not allowed to reserve this listing");
    }

    const existingReservation = await tx.reservation.findFirst({
      where: {
        listingId: listing.id,
        buyerId: buyer.id,
        status: "CONFIRMED",
      },
      select: { id: true },
    });

    if (existingReservation) {
      throw new ApiError(
        409,
        "ACTIVE_RESERVATION_EXISTS",
        "You already have an active reservation for this listing",
      );
    }

    if (input.quantity > listing.quantityAvailable) {
      throw new ApiError(
        409,
        "INSUFFICIENT_QUANTITY",
        "The requested quantity is not available",
      );
    }

    // Server-derived pricing using Prisma Decimal to avoid floating-point errors.
    const unitPrice = listing.price;
    const amount = unitPrice.mul(input.quantity);
    const unitPriceStr = formatDecimal(unitPrice);
    const amountStr = formatDecimal(amount);

    if (
      !mockPaymentMoneySchema.safeParse(unitPriceStr).success ||
      !mockPaymentMoneySchema.safeParse(amountStr).success
    ) {
      throw new ApiError(
        422,
        "AMOUNT_OUT_OF_RANGE",
        "Order total exceeds the supported payment amount range",
      );
    }

    const isFree = amountStr === "0.00";

    if (isFree && input.simulation !== "SUCCESS") {
      throw new ApiError(
        400,
        "FREE_ORDER_SIMULATION_INVALID",
        "Free orders only support the SUCCESS simulation",
      );
    }

    // Simulated FAILURE or CANCEL: record the attempt only; leave stock and reservations untouched.
    if (input.simulation !== "SUCCESS") {
      const status: MockPaymentStatus = input.simulation === "FAILURE" ? "FAILED" : "CANCELLED";
      const payment = await tx.mockPayment.create({
        data: {
          buyerId: buyer.id,
          listingId: listing.id,
          reservationId: null,
          idempotencyKey: input.idempotencyKey,
          quantity: input.quantity,
          unitPrice,
          amount,
          currency: "LKR",
          isMock: true,
          simulation: input.simulation,
          status,
        },
      });

      return { payment, businessOwnerId: null };
    }

    // SUCCESS (paid or free): atomically decrement stock, create reservation, and create payment.
    const update = await tx.foodListing.updateMany({
      where: {
        id: listing.id,
        status: "ACTIVE",
        pickupEnd: { gt: now },
        quantityAvailable: { gte: input.quantity },
      },
      data: {
        quantityAvailable: {
          decrement: input.quantity,
        },
      },
    });

    if (update.count !== 1) {
      throw new ApiError(
        409,
        "INSUFFICIENT_QUANTITY",
        "The listing availability has changed. Please try again",
      );
    }

    const remaining = await tx.foodListing.findUnique({
      where: { id: listing.id },
      select: { quantityAvailable: true },
    });

    if (remaining?.quantityAvailable === 0) {
      await tx.foodListing.update({
        where: { id: listing.id },
        data: { status: "SOLD_OUT" },
      });
    }

    const reservation = await tx.reservation.create({
      data: {
        listingId: listing.id,
        buyerId: buyer.id,
        quantity: input.quantity,
        unitPrice,
        totalPrice: amount,
        pickupCode: generatePickupCode(),
      },
    });

    const payment = await tx.mockPayment.create({
      data: {
        buyerId: buyer.id,
        listingId: listing.id,
        reservationId: reservation.id,
        idempotencyKey: input.idempotencyKey,
        quantity: input.quantity,
        unitPrice,
        amount,
        currency: "LKR",
        isMock: true,
        simulation: "SUCCESS",
        status: isFree ? "NOT_REQUIRED" : "SUCCEEDED",
      },
    });

    return {
      payment,
      businessOwnerId: listing.business.ownerId,
    };
  });
}

/**
 * Processes a demo mock checkout attempt with idempotency replay handling.
 * Returns `replayed: true` (HTTP 200) for an existing identical attempt, or
 * `replayed: false` (HTTP 201) for a newly recorded outcome.
 */
export async function processMockCheckout(
  input: MockCheckoutInput,
  buyer: CheckoutBuyer,
): Promise<MockCheckoutResponse> {
  // Look up existing attempt first, before checking mutable listing stock/price.
  const existing = await prisma.mockPayment.findUnique({
    where: {
      buyerId_idempotencyKey: {
        buyerId: buyer.id,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });

  if (existing) {
    return resolveReplay(existing, input);
  }

  let result: CheckoutTransactionResult | undefined;

  for (let attempt = 1; attempt <= MAX_PICKUP_CODE_ATTEMPTS; attempt++) {
    try {
      result = await runCheckoutAttempt(input, buyer);
      break;
    } catch (error) {
      if (isIdempotencyConflict(error)) {
        const concurrent = await prisma.mockPayment.findUnique({
          where: {
            buyerId_idempotencyKey: {
              buyerId: buyer.id,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });
        if (concurrent) {
          return resolveReplay(concurrent, input);
        }
        throw new ApiError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "A checkout attempt with this retry key is already recorded",
        );
      }

      if (isPickupCodeCollision(error)) {
        if (attempt < MAX_PICKUP_CODE_ATTEMPTS) {
          continue;
        }
        throw new ApiError(
          409,
          "PICKUP_CODE_GENERATION_FAILED",
          "Unable to generate a unique pickup code. Please try again",
        );
      }

      if (isActiveReservationConflict(error)) {
        throw new ApiError(
          409,
          "ACTIVE_RESERVATION_EXISTS",
          "You already have an active reservation for this listing",
        );
      }

      throw error;
    }
  }

  if (!result) {
    throw new Error("Mock checkout failed unexpectedly");
  }

  const serialized = serializeMockPayment(result.payment);

  // Notify buyer and seller only for newly committed successful/free reservations.
  if (
    serialized.reservationId &&
    result.businessOwnerId &&
    (serialized.status === "SUCCEEDED" || serialized.status === "NOT_REQUIRED")
  ) {
    await Promise.all([
      notifySafely({
        userId: buyer.id,
        type: "RESERVATION_CONFIRMED",
        title: "Reservation confirmed",
        message: "Your food reservation has been confirmed.",
        listingId: serialized.listingId,
        reservationId: serialized.reservationId,
      }),
      notifySafely({
        userId: result.businessOwnerId,
        type: "NEW_RESERVATION",
        title: "New reservation",
        message: "A buyer has reserved food from your listing.",
        listingId: serialized.listingId,
        reservationId: serialized.reservationId,
      }),
    ]);
  }

  return {
    payment: serialized,
    replayed: false,
  };
}

