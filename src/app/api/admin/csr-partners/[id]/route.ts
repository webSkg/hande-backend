import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { partnerSchema } from "@/lib/about-schema";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { refreshAfter } from "@/lib/public-cache";

type Context = { params: Promise<{id:string}> };
async function write(request: NextRequest, {params}: Context) {
  if (!await authorized(request, true)) return forbidden();
  const {id} = await params;
  const remove = request.method === "DELETE";
  const parsed = remove ? null : partnerSchema.safeParse(await request.json().catch(() => null));
  if (parsed && !parsed.success) return privateJson({ error: parsed.error.issues[0].message }, 400);
  const result = await prisma.partner.updateMany({
    where:{id, isCsr:true, deletedAt:null}, data:parsed ? parsed.data : {deletedAt:new Date(), active:false},
  });
  return result.count ? privateJson({saved:true}) : privateJson({error:"Partner not found."},404);
}
export const PUT = refreshAfter("csr-partners", write);
export const DELETE = refreshAfter("csr-partners", write);
