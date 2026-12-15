import { prisma } from "@/lib/prisma";
import { deleteListingImageFiles } from "@/server/modules/uploads/uploads.service";

// Owner: Kalindu. Deletes the photos of listings that are over (EXPIRED or CANCELLED).
// Photos are not needed after that, so this saves storage. The listing itself stays for history and analytics.
// Run it from the scheduler about once an hour (see docs/api/image-cleanup.md).

export type ImageCleanupResult = {
  photosFound: number;
  filesDeleted: number;
  notInBucket: number;
  failed: number;
  timestamp: string;
};

const BATCH_SIZE = 500;
type Deleter = typeof deleteListingImageFiles;

/**
 * Photo rows are removed only after the file is gone from S3, so a failed delete is retried on the next run.
 * If S3 is not configured this throws and nothing is changed.
 */
export async function runImageCleanupJob(deleteFiles: Deleter = deleteListingImageFiles): Promise<ImageCleanupResult> {
  const images = await prisma.listingImage.findMany({
    where: { listing: { status: { in: ["EXPIRED", "CANCELLED"] } } },
    select: { id: true, imageUrl: true },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE,
  });

  const timestamp = new Date().toISOString();
  if (images.length === 0) return { photosFound: 0, filesDeleted: 0, notInBucket: 0, failed: 0, timestamp };

  const outcome = await deleteFiles(images.map((i) => i.imageUrl));
  const done = new Set([...outcome.deleted, ...outcome.skipped]);
  const doneIds = images.filter((i) => done.has(i.imageUrl)).map((i) => i.id);
  if (doneIds.length > 0) await prisma.listingImage.deleteMany({ where: { id: { in: doneIds } } });

  return {
    photosFound: images.length,
    filesDeleted: outcome.deleted.length,
    notInBucket: outcome.skipped.length,
    failed: outcome.failed.length,
    timestamp,
  };
}
