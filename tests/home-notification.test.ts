import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationSchema, publicNotification } from "../src/lib/home-notification";

const start = Date.parse("2027-01-01T11:00:00+05:30");
const end = start + 86_400_000;
const poster = {
  title: "Happy New Year", message: "Support education", printed: true,
  imageUrl: "/posters/new-year-2027.webp", enabled: true,
  startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(),
};

test("a cached poster is active only during [start, end)", () => {
  assert.deepEqual(publicNotification(poster, start - 1), { startsAt: poster.startsAt });
  assert.equal(publicNotification(poster, start)?.title, poster.title);
  assert.equal(publicNotification(poster, end - 1)?.imageUrl, poster.imageUrl);
  assert.equal(publicNotification(poster, end), null);
  assert.equal(publicNotification({ ...poster, enabled: false }, start), null);
  assert.equal(publicNotification(undefined, start), null);
});

test("reject invalid dates, destinations, and unsupported media", () => {
  for (const change of [
    { startsAt: poster.endsAt }, { endsAt: poster.startsAt }, { startsAt: "2027-02-30T12:00:00Z" },
    { endsAt: "2027-01-02T17:00" }, { imageUrl: "//example.org/p.png" }, { imageUrl: "javascript:void(0)" },
    { imageUrl: "/uploads/hemt-public-123-abcd.pdf" }, { href: "https://example.org" }, { title: " " },
  ]) {
    const invalid = { ...poster, ...change };
    assert.equal(notificationSchema.safeParse(invalid).success, false);
    assert.equal(publicNotification(invalid, start), null);
  }
  for (const imageUrl of ["/uploads/hemt-public-123456789-abcd1234.webp",
    "https://res.cloudinary.com/demo/image/upload/v123/hemt/public-documents/picture.webp"]) {
    assert.ok(notificationSchema.safeParse({ ...poster, imageUrl }).success);
  }
});
