import { CsrStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { NextRequest } from "next/server";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";

export async function GET(request:NextRequest) {
  if (!await authorized(request)) return forbidden();
  const q = request.nextUrl.searchParams;
  const status = q.get("status"), term = q.get("company")?.trim().slice(0,180);
  const page = Math.max(1,Math.min(100000,parseInt(q.get("page") ?? "1",10)||1));
  if (status && !Object.values(CsrStatus).includes(status as CsrStatus)) return privateJson({error:"Invalid status."},400);
  const where:Prisma.CsrEnquiryWhereInput = {
    ...(status ? {status:status as CsrStatus}:{}),
    ...(term ? {company:{contains:term,mode:"insensitive"}}:{}),
  };
  const rows = await prisma.csrEnquiry.findMany({
    where,orderBy:[{createdAt:"desc"},{id:"desc"}], skip:(page-1)*20,take:21,
    select:{id:true,company:true,contact:true,area:true,status:true,createdAt:true},
  });
  return privateJson({items:rows.slice(0,20),more:rows.length>20});
}
