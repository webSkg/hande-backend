import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function authorized(request: NextRequest, content = false) {
  const session = await getAdminSession(request);
  if (!session || typeof session.adminId !== "string") return false;
  const account = await prisma.adminUser.findUnique({
    where: { id: session.adminId }, select: { active: true, role: true },
  });
  return account?.active && (["ADMIN", "SUPER_ADMIN"].includes(account.role) ||
    (content && account.role === "CONTENT_MANAGER"));
}

export function privateJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export const forbidden = () => privateJson({error:"Administrator access required."}, 403);
