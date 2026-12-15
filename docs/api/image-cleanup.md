# Expired photo cleanup

When a listing is over (`EXPIRED` or `CANCELLED`) its photos are not needed any more. This job deletes the files from S3 and the photo rows from the database. The listing, its reservations and the analytics stay. Owner: Kalindu.

`GET` or `POST /api/v1/cron/cleanup-images`, secured like the other jobs: `Authorization: Bearer <CRON_SECRET>` or header `x-cron-secret`.

Response:

```json
{ "data": { "photosFound": 12, "filesDeleted": 12, "notInBucket": 0, "failed": 0, "timestamp": "..." } }
```

- Handles up to 500 photos per run. Run it about once an hour; a bigger backlog is cleared over a few runs.
- A photo row is deleted only after its file is gone from S3. A failed delete (`failed`) is retried on the next run.
- Photos that are not in our bucket (for example demo seed images with outside links) have no file to delete, so only their row is removed (`notInBucket`).
- If the `AWS_*` values are missing the job fails with `503 UPLOADS_NOT_CONFIGURED` and changes nothing.
- Safety net: the S3 lifecycle rule on `listings/` deletes anything older than 14 days, including photos that were uploaded but never attached to a listing.
- Listings without photos are normal, so the app shows a placeholder for them.
