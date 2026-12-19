import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { fakePrisma, loadModule } from "../../../tests/fake-database.mjs";
import { BASE_URL, uploadsService } from "../../uploads/tests/s3-setup.mjs";

mock.method(console, "error", () => {});

const images = [
  { id: "i1", imageUrl: BASE_URL + "listings/s/1.jpg" },
  { id: "i2", imageUrl: "https://elsewhere.test/2.jpg" },
  { id: "i3", imageUrl: BASE_URL + "listings/s/3.jpg" },
];

function cleanup(found, outcome) {
  const prisma = fakePrisma({ "listingImage.findMany": found });
  const job = loadModule(new URL("../../jobs/image-cleanup.job.ts", import.meta.url), {
    "@/lib/prisma": { prisma },
    "@/server/modules/uploads/uploads.service": { deleteListingImageFiles: async () => outcome },
  });
  const deleteFiles = async (urls) => (outcome.asked = urls, outcome);
  return { prisma, result: job.runImageCleanupJob(deleteFiles) };
}

test("photos of expired and cancelled listings are cleaned up, oldest first", async () => {
  const { prisma, result } = cleanup([], {});
  assert.deepEqual(await result.then((r) => [r.photosFound, r.filesDeleted]), [0, 0]);
  const query = prisma.callsTo("listingImage.findMany")[0];
  assert.deepEqual(query.where, { listing: { status: { in: ["EXPIRED", "CANCELLED"] } } });
  assert.deepEqual([query.orderBy, query.take], [{ createdAt: "asc" }, 500]);
  assert.equal(prisma.callsTo("listingImage.deleteMany").length, 0);
});

test("a photo row is removed only after its file is gone", async () => {
  const outcome = { deleted: [images[0].imageUrl], skipped: [images[1].imageUrl], failed: [images[2].imageUrl] };
  const { prisma, result } = cleanup(images, outcome);
  const summary = await result;
  assert.deepEqual(outcome.asked, images.map((i) => i.imageUrl));
  assert.deepEqual(prisma.callsTo("listingImage.deleteMany")[0].where, { id: { in: ["i1", "i2"] } });
  assert.deepEqual([summary.photosFound, summary.filesDeleted, summary.notInBucket, summary.failed], [3, 1, 1, 1]);
});

test("many photos are deleted from S3 in batches of 1000", async () => {
  const { service, sent } = uploadsService();
  const ours = Array.from({ length: 1001 }, (_, i) => `${BASE_URL}listings/s/${i}.jpg`);
  const result = await service.deleteListingImageFiles([...ours, "https://elsewhere.test/x.jpg"]);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].input.Delete.Objects.length, 1000);
  assert.deepEqual([result.deleted.length, result.skipped, result.failed.length], [1001, ["https://elsewhere.test/x.jpg"], 0]);
});

test("when S3 fails the photos are kept for the next run", async () => {
  const { service } = uploadsService({ failSend: true });
  const result = await service.deleteListingImageFiles([BASE_URL + "listings/s/1.jpg"]);
  assert.deepEqual(result, { deleted: [], skipped: [], failed: [BASE_URL + "listings/s/1.jpg"] });
  await assert.rejects(uploadsService({ configured: false }).service.deleteListingImageFiles([BASE_URL + "x.jpg"]), { code: "UPLOADS_NOT_CONFIGURED" });
});
