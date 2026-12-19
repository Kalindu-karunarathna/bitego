import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

export const NOW = Date.UTC(2026, 11, 17, 6, 0);
export const decimal = (value) => ({ value, toNumber: () => value, mul: (n) => decimal(value * n) });

// A listing as the reservation service reads it.
export function listing(changes = {}) {
  return {
    id: "listing-1",
    status: "ACTIVE",
    audience: "EVERYONE",
    quantityAvailable: 5,
    price: decimal(200),
    pickupEnd: new Date(NOW + 3600000),
    business: { ownerId: "seller-1", status: "ACTIVE" },
    category: { b2bSuitability: "SUITABLE", isActive: true },
    ...changes,
  };
}

export const customer = { id: "buyer-1", role: "CUSTOMER" };
export const businessBuyer = { id: "buyer-2", role: "BUSINESS" };

// The reservations service. `left` is the quantity still available after the reservation.
export function reservationsService({ food = listing(), left = 3, buyerShop = { status: "ACTIVE" }, answers = {}, notify } = {}) {
  const notified = [];
  const prisma = fakePrisma({
    "foodListing.findUnique": (args) => (args.select ? { quantityAvailable: left } : food),
    "business.findUnique": buyerShop,
    "reservation.findFirst": null,
    "reservation.create": ({ data }) => ({ id: "reservation-1", ...data }),
    ...answers,
  });
  const service = loadModule(new URL("../reservations.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/notifications/notify": { notify: notify ?? (async (n) => void notified.push(n)) },
  });
  return { service, prisma, notified };
}
