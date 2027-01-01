import type { NextRequest } from "next/server";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { notificationKey, notificationSchema } from "@/lib/home-notification";
import { prisma } from "@/lib/prisma";
import { invalidatePublic } from "@/lib/public-cache";

const where = { key: notificationKey };

export async function GET(request: NextRequest) {
  if (!await authorized(request, true)) return forbidden();
  const setting = await prisma.siteSetting.findUnique({ where, select: { value: true } });
  return privateJson({ notification: setting?.value ?? null });
}

export async function PUT(request: NextRequest) {
  if (!await authorized(request, true)) return forbidden();
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return privateJson({ error: "Expected JSON." }, 415);
  }
  const parsed = notificationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: parsed.error.issues[0].message }, 400);
  const value = parsed.data;
  await prisma.siteSetting.upsert({ where, create: { ...where, value }, update: { value } });
  invalidatePublic("campaigns");
  return privateJson({ notification: value });
}
