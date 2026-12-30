import { refreshAfter } from "@/lib/public-cache";
import { NextRequest, NextResponse } from "next/server";
import { teamMemberSchema } from "@/lib/about-schema";
import { authorized } from "@/lib/csr-access";
import { prisma } from "@/lib/prisma";


type RouteContext = { params: Promise<{ id: string }> };

async function handlePut(request: NextRequest, { params }: RouteContext) {
  if (!await authorized(request,true)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const parsed = teamMemberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    return NextResponse.json(await prisma.teamMember.update({ where: { id }, data: parsed.data }));
  } catch {
    return NextResponse.json({ error: "Unable to update team profile." }, { status: 404 });
  }
}

async function handleDelete(request: NextRequest, { params }: RouteContext) {
  if (!await authorized(request,true)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  try {
    await prisma.teamMember.update({ where: { id }, data: { deletedAt: new Date() } });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: "Team profile not found." }, { status: 404 });
  }
}

export const PUT = refreshAfter("team", handlePut);

export const DELETE = refreshAfter("team", handleDelete);
