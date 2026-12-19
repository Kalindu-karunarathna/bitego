import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

export const NOW = Date.UTC(2026, 11, 17, 6, 0);
export const at = (hours, minutes = 0) => new Date(Date.UTC(2026, 11, 17, hours, minutes));

// One food_listings row with its category, photos and reservations, as the service reads it.
export function listingRow(changes = {}) {
  return {
    id: "listing-1",
    businessId: "business-1",
    categoryId: "category-1",
    category: { id: "category-1", name: "Rice" },
    title: "Rice and curry",
    description: null,
    quantityTotal: 10,
    quantityAvailable: 10,
    unit: "PORTION",
    originalPrice: 500,
    price: 200,
    pickupStart: at(8),
    pickupEnd: at(12),
    pickupNote: null,
    audience: "EVERYONE",
    status: "ACTIVE",
    images: [],
    reservations: [],
    createdAt: at(5),
    updatedAt: at(5),
    ...changes,
  };
}

// The listings service with a fake database and stand-ins for matching, notifications and S3.
export function listingsService(answers = {}, { onListingCreated, notify, deleteFile } = {}) {
  const prisma = fakePrisma(answers);
  const notified = [];
  const deletedFiles = [];
  const service = loadModule(new URL("../listings.service.ts", import.meta.url), {
    "@bitego/shared": { MAX_LISTING_IMAGES: 5 },
    "@/lib/http": { ApiError },
    "@/lib/prisma": { prisma },
    "@/server/modules/matching/matching": { onListingCreated: onListingCreated ?? (async () => {}) },
    "@/server/modules/notifications/notify": { notify: notify ?? (async (n) => void notified.push(n)) },
    "@/server/modules/uploads/uploads.service": {
      listingImageUrl: (_businessId, key) => `https://photos.test/${key}`,
      deleteListingImageFile: deleteFile ?? (async (url) => void deletedFiles.push(url)),
    },
  });
  return { service, prisma, notified, deletedFiles };
}
