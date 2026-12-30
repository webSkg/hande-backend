import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { enquirySchema } from "@/lib/about-schema";
import { uploadForm, maxUpload, removePdf, storePdf, validPdf } from "@/lib/media-files";
import { privateJson } from "@/lib/csr-access";

// Throttle before parsing multipart data. A second, database-backed check limits
// submissions across instances, even when different workers receive the form.
const buckets = new Map<string, {count:number; until:number}>();
function limited(request:Request) {
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "direct";
  const now = Date.now();
  for (const [key,value] of buckets) if (value.until < now) buckets.delete(key);
  const entry = buckets.get(ip);
  if (entry) return ++entry.count > 10;
  if (buckets.size >= 5000) return true;
  buckets.set(ip,{count:1,until:now+60000});
  return false;
}
export async function POST(request:Request) {
  if (limited(request)) return privateJson({error:"Please wait a minute before trying again."},429);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 0 || length > maxUpload + 65536) return privateJson({error:"Submit a form with a PDF of at most 10 MB."},413);
  const form = await uploadForm(request);
  if (!form) return privateJson({error:"Invalid submission."},400);
  const parsed = enquirySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const field = String(parsed.error.issues[0].path[0]);
    return privateJson({error:"Please check the highlighted field.",field},400);
  }
  const {company,website,contact,designation,email,phone,budget,area,message} = parsed.data;
  const attachment = form.get("proposal");
  let pdf:Buffer|null = null;
  if (attachment && !(attachment instanceof File && !attachment.name && !attachment.size)) {
    pdf = attachment instanceof File ? await validPdf(attachment).catch(()=>null) : null;
    if (!pdf) return privateJson({error:"Choose a valid PDF without active content, up to 10 MB.",field:"proposal"},400);
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([email,company.toLowerCase(),area,message.toLowerCase()])).digest("hex");
  let proposalKey:string|null = null;
  try {
    // Fingerprint duplicates are acknowledged identically, without a public record lookup.
    const since = new Date(Date.now()-86400000);
    if (await prisma.csrEnquiry.findFirst({where:{fingerprint,createdAt:{gte:since}},select:{id:true}})) return privateJson({received:true},201);
    if (pdf) proposalKey = await storePdf(pdf,"proposals");
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${email}))::text AS locked`;
      if (await tx.csrEnquiry.findFirst({where:{fingerprint,createdAt:{gte:since}}, select:{id:true}})) return "duplicate";
      if (await tx.csrEnquiry.count({where:{email,createdAt:{gte:new Date(Date.now()-3600000)}}})>=4) return "limited";
      await tx.csrEnquiry.create({data:{company,website,contact,designation,email,phone,budget:budget||null,
        area,message,consentAt:new Date(),proposalKey,fingerprint},select:{id:true}});
      return "created";
    });
    if (result !== "created" && proposalKey) await removePdf(proposalKey,"proposals").catch(()=>{});
    if (result === "limited") return privateJson({error:"Please wait before sending another enquiry."},429);
    return privateJson({received:true},201);
  } catch {
    if (proposalKey) await removePdf(proposalKey,"proposals").catch(()=>{});
    return privateJson({error:"Unable to save your proposal. Please retry."},503);
  }
}
