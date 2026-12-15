import type { MockPaymentSimulation, MockPaymentStatus } from "@bitego/shared";

// Owner: Sachira. Section 4 mock payment refund and reservation-history serialization helpers.

export type RefundTx = {
  mockPayment: {
    findMany: (args: {
      where: { reservationId: { in: string[] }; status: "SUCCEEDED" };
      select: { reservationId: true };
    }) => Promise<Array<{ reservationId: string | null }>>;
    updateMany: (args: {
      where: { reservationId: { in: string[] }; status: "SUCCEEDED" };
      data: { status: "REFUNDED" };
    }) => Promise<{ count: number }>;
  };
};

/**
 * Transitions any SUCCEEDED mock payments linked to the given newly cancelled
 * reservations to REFUNDED inside the caller's transaction.
 *
 * - Leaves NOT_REQUIRED (free) payments unchanged (SQL CHECK forbids refunding zero-amount rows).
 * - Leaves cash-on-pickup reservations (no MockPayment row) unchanged.
 * - Preserves original amount, unitPrice, simulation, and reservationId.
 *
 * Returns the set of reservation IDs whose demo payment was actually refunded.
 */
export async function refundMockPaymentsForReservations(
  tx: RefundTx,
  reservationIds: string[],
): Promise<Set<string>> {
  if (reservationIds.length === 0) {
    return new Set();
  }

  const eligible = await tx.mockPayment.findMany({
    where: {
      reservationId: { in: reservationIds },
      status: "SUCCEEDED",
    },
    select: { reservationId: true },
  });

  const targetIds = eligible
    .map((row) => row.reservationId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  if (targetIds.length === 0) {
    return new Set();
  }

  await tx.mockPayment.updateMany({
    where: {
      reservationId: { in: targetIds },
      status: "SUCCEEDED",
    },
    data: {
      status: "REFUNDED",
    },
  });

  return new Set(targetIds);
}

export type ReservationMockPaymentSummary = {
  id: string;
  status: MockPaymentStatus;
  amount: string;
  currency: string;
  isMock: boolean;
  simulation: MockPaymentSimulation;
};

type RawMockPaymentSummary = {
  id: string;
  status: MockPaymentStatus;
  amount: { toFixed: (dp: number) => string } | string | number;
  currency: string;
  isMock: boolean;
  simulation: MockPaymentSimulation;
};

export function serializeReservationMockPayment(
  payment: RawMockPaymentSummary | null | undefined,
): ReservationMockPaymentSummary | null {
  if (!payment) return null;
  const amount =
    typeof payment.amount === "object" &&
    payment.amount !== null &&
    typeof payment.amount.toFixed === "function"
      ? payment.amount.toFixed(2)
      : Number(payment.amount).toFixed(2);

  return {
    id: payment.id,
    status: payment.status,
    amount,
    currency: payment.currency.trim(),
    isMock: payment.isMock,
    simulation: payment.simulation,
  };
}

