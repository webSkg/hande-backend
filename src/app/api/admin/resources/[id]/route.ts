import { refreshAfter } from "@/lib/public-cache";
import { NextRequest, NextResponse } from "next/server";
import { resourceSchema as schema } from "@/lib/about-schema";
import { prisma } from "@/lib/prisma";
import { authorized } from "@/lib/csr-access";
async function handlePut(request:NextRequest,{params}:{params:Promise<{id:string}>}){if(!await authorized(request,true))return NextResponse.json({error:"Unauthorized"},{status:401});const {id}=await params;const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0].message},{status:400});try{return NextResponse.json(await prisma.resource.update({where:{id},data:parsed.data}));}catch{return NextResponse.json({error:"Unable to update resource."},{status:409});}}
async function handleDelete(request:NextRequest,{params}:{params:Promise<{id:string}>}){if(!await authorized(request,true))return NextResponse.json({error:"Unauthorized"},{status:401});const {id}=await params;await prisma.resource.update({where:{id},data:{deletedAt:new Date()}});return NextResponse.json({deleted:true});}

export const PUT = refreshAfter("resources", handlePut);

export const DELETE = refreshAfter("resources", handleDelete);
