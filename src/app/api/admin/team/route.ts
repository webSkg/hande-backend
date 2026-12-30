import { refreshAfter } from "@/lib/public-cache";
import { NextRequest, NextResponse } from "next/server";
import { teamMemberSchema } from "@/lib/about-schema";
import { authorized } from "@/lib/csr-access";
import { prisma } from "@/lib/prisma";


export async function GET(request: NextRequest) {
  if (!await authorized(request,true)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await prisma.teamMember.findMany({ where: { deletedAt: null }, orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }));
}

async function handlePost(request: NextRequest) {
  if (!await authorized(request,true)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = teamMemberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  return NextResponse.json(await prisma.teamMember.create({ data: parsed.data }), { status: 201 });
}

export const POST = refreshAfter("team", handlePost);
