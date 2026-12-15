import { connection, type NextRequest } from "next/server";
import { ApiError, ok, route } from "@/lib/http";
import { runImageCleanupJob } from "@/server/modules/jobs/image-cleanup.job";

// Owner: Kalindu. Scheduled job endpoint: deletes photos of expired and cancelled listings.
// Secured with CRON_SECRET (via Bearer token or x-cron-secret header), same as the other jobs.

function verifyCronAuth(req: NextRequest): void {
  const secret = process.env.CRON_SECRET;
  if (!secret || !secret.trim()) {
    throw new ApiError(503, "CRON_NOT_CONFIGURED", "Scheduled jobs are not configured");
  }
  const authHeader = req.headers.get("authorization");
  const customHeader = req.headers.get("x-cron-secret");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (token !== secret && customHeader !== secret) {
    throw new ApiError(401, "UNAUTHORIZED", "Invalid or missing cron secret");
  }
}

async function handle(req: NextRequest) {
  await connection();
  verifyCronAuth(req);
  return ok(await runImageCleanupJob());
}

export const GET = route(handle);
export const POST = route(handle);
