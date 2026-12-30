import type { NextRequest } from "next/server";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { prisma } from "@/lib/prisma";
import { readPdf } from "@/lib/media-files";

export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}) {
  if (!await authorized(request,true)) return forbidden();
  const {id}=await params;
  const doc=await prisma.resource.findFirst({where:{id,deletedAt:null,type:"NGO_DOCUMENT"},select:{documentUrl:true}});
  if (!doc?.documentUrl) return privateJson({error:"Document unavailable."},404);
  try {
    const bytes=await readPdf(doc.documentUrl,"documents");
    return new Response(new Uint8Array(bytes),{headers:{
      "Content-Type":"application/pdf","Content-Disposition":"attachment; filename=document.pdf",
      "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
    }});
  } catch {return privateJson({error:"Unable to retrieve file."},502)}
}
