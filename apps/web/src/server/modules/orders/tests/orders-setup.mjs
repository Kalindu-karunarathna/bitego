import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

// One reservation row on a seller's listing, as the orders service reads it.
export function orderRow(changes = {}) {
  return {
    id: "reservation-1",
    quantity: 2,
    unitPrice: 200,
    totalPrice: 400,
    status: "CONFIRMED",
    pickedUpAt: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: new Date("2026-12-17T05:00:00Z"),
    buyer: { fullName: "Nimal Perera", role: "CUSTOMER", phone: "0771234567" },
    listing: {
      id: "listing-1",
      title: "Rice and curry",
      unit: "PORTION",
      pickupStart: new Date("2026-12-17T08:00:00Z"),
      pickupEnd: new Date("2026-12-17T12:00:00Z"),
      images: [{ imageUrl: "https://photos.test/1.jpg" }],
    },
    ...changes,
  };
}

export function ordersService(answers = {}) {
  const prisma = fakePrisma(answers);
  const service = loadModule(new URL("../orders.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
  });
  return { service, prisma };
}
