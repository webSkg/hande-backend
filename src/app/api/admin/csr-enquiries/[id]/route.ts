import type { NextRequest } from "next/server";
import { CsrStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { readPdf } from "@/lib/media-files";
type Context = {params:Promise<{id:string}>};
export async function GET(request:NextRequest,{params}:Context) {
  if (!await authorized(request)) return forbidden();
  const {id} = await params;
  const enquiry = await prisma.csrEnquiry.findUnique({where:{id},omit:{fingerprint:true}});
  if (!enquiry) return privateJson({error:"Enquiry not found."},404);
  const {proposalKey,...fields} = enquiry;
  if (!request.nextUrl.searchParams.has("proposal")) return privateJson({...fields,hasProposal:Boolean(proposalKey)});
  if (!proposalKey) return privateJson({error:"No proposal attached."},404);
  try {
    const bytes = await readPdf(proposalKey,"proposals");
    return new Response(new Uint8Array(bytes),{headers:{
      "Content-Type":"application/pdf","Content-Disposition":"attachment; filename=csr-proposal.pdf",
      "X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store","Content-Security-Policy":"sandbox",
    }});
  } catch { return privateJson({error:"Unable to retrieve proposal."},502); }
}

const update = z.object({status:z.enum(CsrStatus),notes:z.string().max(10000)}).partial().strict()
  .refine(data=>Object.keys(data).length>0);

export async function PATCH(request:NextRequest,{params}:Context) {
  if (!await authorized(request)) return forbidden();
  const {id} = await params;
  const input = update.safeParse(await request.json().catch(()=>null));
  if (!input.success) return privateJson({error:"Invalid status or notes."},400);
  const saved = await prisma.csrEnquiry.updateMany({where:{id},data:input.data});
  return saved.count ? privateJson({saved:true}) : privateJson({error:"Enquiry not found."},404);
}
