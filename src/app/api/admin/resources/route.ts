import { refreshAfter } from "@/lib/public-cache";
import { NextRequest, NextResponse } from "next/server";
import { resourceSchema as schema } from "@/lib/about-schema";
import { prisma } from "@/lib/prisma";
import { authorized } from "@/lib/csr-access";
export async function GET(request:NextRequest){if(!await authorized(request,true))return NextResponse.json({error:"Unauthorized"},{status:401});return NextResponse.json(await prisma.resource.findMany({where:{deletedAt:null},orderBy:{createdAt:"desc"}}))}
async function handlePost(request:NextRequest){if(!await authorized(request,true))return NextResponse.json({error:"Unauthorized"},{status:401});const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0].message},{status:400});try{return NextResponse.json(await prisma.resource.create({data:parsed.data}),{status:201})}catch{return NextResponse.json({error:"Unable to create resource."},{status:409})}}

export const POST = refreshAfter("resources", handlePost);
