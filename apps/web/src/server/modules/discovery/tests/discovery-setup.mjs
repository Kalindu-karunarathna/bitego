import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

export const NOW = Date.UTC(2026, 11, 17, 6, 0);

// Prisma returns prices as Decimal values.
export const decimal = (value) => ({ toNumber: () => value, mul: (n) => decimal(value * n) });

// One listing as the discovery service reads it. The shop is in Colombo by default.
export function foodRow(id, changes = {}) {
  return {
    id,
    title: "Rice and curry",
    description: null,
    quantityTotal: 10,
    quantityAvailable: 4,
    unit: "PORTION",
    originalPrice: decimal(500),
    price: decimal(200),
    pickupStart: new Date(NOW + 3600000),
    pickupEnd: new Date(NOW + 4 * 3600000),
    pickupNote: null,
    audience: "EVERYONE",
    status: "ACTIVE",
    createdAt: new Date(NOW - 3600000),
    category: { id: "category-1", name: "Rice", description: null, iconUrl: null },
    business: { id: "shop-1", name: "Green Leaf", type: "CAFE", addressLine: "1 Main St", city: "Colombo", district: null, latitude: 6.9271, longitude: 79.8612 },
    images: [],
    ...changes,
  };
}

export function discoveryService(answers = {}) {
  const prisma = fakePrisma(answers);
  const service = loadModule(new URL("../discovery.service.ts", import.meta.url), {
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
  });
  return { service, prisma, query: () => prisma.callsTo("foodListing.findMany")[0] };
}
