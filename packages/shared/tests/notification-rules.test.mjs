import assert from "node:assert/strict";
import test from "node:test";
import { ID, errorsOf, notifications, preferences } from "./schemas.mjs";

const { registerPushTokenSchema, removePushTokenSchema, listNotificationsQuerySchema, pickupRouteRequestSchema } = notifications;
const { updatePreferencesSchema } = preferences;

test("a phone registers with a token and Android or iOS", () => {
  assert.deepEqual(registerPushTokenSchema.parse({ token: " ExponentPushToken[abc] ", platform: "IOS" }), {
    token: "ExponentPushToken[abc]",
    platform: "IOS",
  });
  assert.equal(errorsOf(registerPushTokenSchema, { token: "   ", platform: "IOS" }).token, "Token is required");
  assert.equal(errorsOf(registerPushTokenSchema, { token: "t", platform: "WEB" }).platform, "Platform must be ANDROID or IOS");
  assert.equal(errorsOf(removePushTokenSchema, { token: "" }).token, "Token is required");
});

test("the notification list starts on page 1", () => {
  assert.deepEqual(listNotificationsQuerySchema.parse({}), { page: 1 });
  assert.deepEqual(listNotificationsQuerySchema.parse({ page: "3", unread: "true" }), { page: 3, unread: "true" });
  assert.ok(errorsOf(listNotificationsQuerySchema, { page: "0" }).page);
  assert.ok(errorsOf(listNotificationsQuerySchema, { unread: "yes" }).unread);
});

test("the notification radius is a whole number from 1 to 50 km", () => {
  assert.deepEqual(errorsOf(updatePreferencesSchema, { notifyRadiusKm: 50 }), {});
  for (const notifyRadiusKm of [0, 51, 2.5]) assert.ok(errorsOf(updatePreferencesSchema, { notifyRadiusKm }).notifyRadiusKm, String(notifyRadiusKm));
});

test("a saved location can be cleared and must be on the map", () => {
  assert.deepEqual(errorsOf(updatePreferencesSchema, { approxLatitude: null, approxLongitude: null }), {});
  assert.ok(errorsOf(updatePreferencesSchema, { approxLatitude: 91 }).approxLatitude);
});

test("at most 20 favourite categories can be chosen", () => {
  assert.deepEqual(errorsOf(updatePreferencesSchema, { preferredCategoryIds: Array(20).fill(ID) }), {});
  assert.ok(errorsOf(updatePreferencesSchema, { preferredCategoryIds: Array(21).fill(ID) }).preferredCategoryIds);
  assert.ok(errorsOf(updatePreferencesSchema, { preferredCategoryIds: ["rice"] })["preferredCategoryIds.0"]);
});

test("a pickup route request cannot choose its own destination", () => {
  const origin = { latitude: 6.9, longitude: 79.8 };
  assert.deepEqual(errorsOf(pickupRouteRequestSchema, { reservationId: ID, origin }), {});
  assert.ok(Object.keys(errorsOf(pickupRouteRequestSchema, { reservationId: ID, origin, destination: origin })).length > 0);
});
