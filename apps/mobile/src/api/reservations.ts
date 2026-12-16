import type {
  MockCheckoutInput,
  MockCheckoutResponse,
  MockPaymentSimulation,
  MockPaymentStatus,
} from "@bitego/shared";
import { apiFetch } from "@/api/client";

export type ReservationMockPayment = {
  id: string;
  status: MockPaymentStatus;
  amount: string;
  currency: string;
  isMock: boolean;
  simulation: MockPaymentSimulation;
};

export type Reservation = {
  id: string;
  listingId: string;
  buyerId: string;
  quantity: number;
  unitPrice: string | number;
  totalPrice: string | number;
  status: string;
  pickupCode: string;
  pickedUpAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  mockPayment?: ReservationMockPayment | null;

  listing: {
    id: string;
    title: string;
    description: string | null;
    unit: string;
    pickupStart: string;
    pickupEnd: string;
    pickupNote: string | null;

    category: {
      id: string;
      name: string;
    };

    business: {
      id: string;
      name: string;
      addressLine: string;
      city: string;
      district: string;
      contactNo: string | null;
    };

    images: {
      id: string;
      imageUrl: string;
      isPrimary: boolean;
    }[];
  };
};

export async function getBuyerReservations(): Promise<Reservation[]> {
  return apiFetch<Reservation[]>("/reservations");
}
export async function createBuyerReservation(
  listingId: string,
  quantity: number,
): Promise<Reservation> {
  return apiFetch<Reservation>("/reservations", {
    method: "POST",
    body: { listingId, quantity },
  });
}
export async function cancelBuyerReservation(
  reservationId: string,
  reason?: string,
): Promise<Reservation> {
  return apiFetch<Reservation>(
    `/reservations/${encodeURIComponent(reservationId)}`,
    {
      method: "PATCH",
      body: reason ? { reason } : {},
    },
  );
}

/** Submits a demo mock checkout attempt with client-supplied idempotency key. */
export async function checkoutMockPayment(
  input: MockCheckoutInput,
): Promise<MockCheckoutResponse> {
  return apiFetch<MockCheckoutResponse>("/reservations/checkout", {
    method: "POST",
    body: input,
  });
}