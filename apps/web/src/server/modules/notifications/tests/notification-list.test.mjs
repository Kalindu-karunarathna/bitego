import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, fakePrisma, loadModule } from "../../../tests/fake-database.mjs";

const row = (n) => ({
  id: `n${n}`,
  type: "NEW_RESERVATION",
  title: "New reservation",
  message: "A buyer reserved food",
  isRead: false,
  createdAt: new Date(Date.UTC(2026, 11, 17, 6, n)),
  listingId: null,
  reservationId: null,
});

function notifications(answers) {
  const prisma = fakePrisma(answers);
  const service = loadModule(new URL("../notifications.service.ts", import.meta.url), { "@/lib/http": { ApiError }, "@/lib/prisma": { prisma } });
  return { service, prisma };
}

test("notifications come 20 per page, newest first", async () => {
  const { service, prisma } = notifications({ "notification.findMany": [], "notification.count": 0 });
  await service.listNotifications("user-1", { page: 3, unreadOnly: false });
  const query = prisma.callsTo("notification.findMany")[0];
  assert.equal(query.skip, 40);
  assert.equal(query.take, 21);
  assert.deepEqual(query.orderBy, { createdAt: "desc" });
});

test("there is a next page only when more notifications exist", async () => {
  const full = notifications({ "notification.findMany": Array.from({ length: 21 }, (_, i) => row(i)), "notification.count": 5 });
  const page = await full.service.listNotifications("user-1", { page: 1, unreadOnly: false });
  assert.equal(page.notifications.length, 20);
  assert.equal(page.hasMore, true);
  const short = notifications({ "notification.findMany": [row(1)], "notification.count": 1 });
  assert.equal((await short.service.listNotifications("user-1", { page: 1, unreadOnly: false })).hasMore, false);
});

test("the unread count includes all unread notifications, whatever the filter", async () => {
  const { service, prisma } = notifications({ "notification.findMany": [row(1)], "notification.count": 7 });
  const page = await service.listNotifications("user-1", { page: 1, unreadOnly: true });
  assert.equal(page.unreadCount, 7);
  assert.deepEqual(prisma.callsTo("notification.findMany")[0].where, { userId: "user-1", isRead: false });
  assert.deepEqual(prisma.callsTo("notification.count")[0].where, { userId: "user-1", isRead: false });
  assert.equal(page.notifications[0].createdAt, "2026-12-17T06:01:00.000Z");
});

test("a user can mark only their own notification as read", async () => {
  const other = notifications({ "notification.findUnique": { id: "n1", userId: "user-2", isRead: false } });
  await assert.rejects(other.service.markOneRead("user-1", "n1"), { status: 404, code: "NOT_FOUND" });
  assert.equal(other.prisma.callsTo("notification.update").length, 0);
  const own = notifications({ "notification.findUnique": { id: "n1", userId: "user-1", isRead: false }, "notification.update": { id: "n1", isRead: true } });
  assert.deepEqual(await own.service.markOneRead("user-1", "n1"), { id: "n1", isRead: true });
});

test("a notification that is already read is not saved again", async () => {
  const { service, prisma } = notifications({ "notification.findUnique": { id: "n1", userId: "user-1", isRead: true } });
  assert.deepEqual(await service.markOneRead("user-1", "n1"), { id: "n1", isRead: true });
  assert.equal(prisma.callsTo("notification.update").length, 0);
});

test("mark all as read changes only the user's unread notifications", async () => {
  const { service, prisma } = notifications({ "notification.updateMany": { count: 4 } });
  assert.deepEqual(await service.markAllRead("user-1"), { updatedCount: 4 });
  assert.deepEqual(prisma.callsTo("notification.updateMany")[0].where, { userId: "user-1", isRead: false });
});
