import { z } from "zod";
import { storedFile } from "./about-schema";

export const notificationKey = "homeNotification";

// The poster links to /donate. Editors cannot add arbitrary HTML or redirect URLs.
export const notificationSchema = z.strictObject({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(100),
  message: z.string().trim().max(280),
  imageUrl: z.string().trim().max(2048).refine(
    url => /^\/posters\/[a-z0-9-]+\.webp$/.test(url) || storedFile(url),
    "Upload a JPG, PNG or WebP poster."
  ),
  // If the artwork already includes its own text and button, keep them as accessible copy.
  printed: z.boolean(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
}).refine(value => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
  message: "The end must be after the start.", path: ["endsAt"],
});

// Cache the setting, never its visibility. End is exclusive, even on a cache hit.
export function publicNotification(raw: unknown, now = Date.now()) {
  if (!raw) return null;
  const parsed = notificationSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.enabled) return null;
  const { startsAt, endsAt, title, message, imageUrl, printed } = parsed.data;
  if (now >= Date.parse(endsAt)) return null;
  if (now < Date.parse(startsAt)) return { startsAt };
  return { startsAt, endsAt, title, message, imageUrl, printed };
}
