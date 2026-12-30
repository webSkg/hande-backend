import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { partnerSchema } from "@/lib/about-schema";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { refreshAfter } from "@/lib/public-cache";

export async function GET(request: NextRequest) {
  if (!await authorized(request, true)) return forbidden();
  return privateJson(await prisma.partner.findMany({
    where: {isCsr: true, deletedAt: null}, orderBy: [{sortOrder:"asc"},{name:"asc"}],
  }));
}
export const POST = refreshAfter("csr-partners", async (request: NextRequest) => {
  if (!await authorized(request, true)) return forbidden();
  const data = partnerSchema.safeParse(await request.json().catch(() => null));
  if (!data.success) return privateJson({ error: data.error.issues[0].message }, 400);
  return privateJson(await prisma.partner.create({data:{...data.data, isCsr:true}}),201);
});
