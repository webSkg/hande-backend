import { refreshAfter } from "@/lib/public-cache";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-auth";
async function handlePatch(request:NextRequest,{params}:{params:Promise<{id:string}>}){if(!await getAdminSession(request))return NextResponse.json({error:"Unauthorized"},{status:401});const {id}=await params;const body=await request.json().catch(()=>null);if(!["PENDING","PAID","FAILED","REFUNDED","CANCELLED"].includes(body?.status))return NextResponse.json({error:"Invalid status"},{status:400});return NextResponse.json(await prisma.donation.update({where:{id},data:{status:body.status}}));}
async function handleDelete(request:NextRequest,{params}:{params:Promise<{id:string}>}){if(!await getAdminSession(request))return NextResponse.json({error:"Unauthorized"},{status:401});const {id}=await params;await prisma.donation.update({where:{id},data:{deletedAt:new Date()}});return NextResponse.json({deleted:true});}

export const PATCH = refreshAfter("causes", handlePatch);

export const DELETE = refreshAfter("causes", handleDelete);
