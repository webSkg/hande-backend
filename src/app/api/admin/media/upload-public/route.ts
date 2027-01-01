import type { NextRequest } from "next/server";
import { authorized, forbidden, privateJson } from "@/lib/csr-access";
import { prisma } from "@/lib/prisma";
import { uploadForm, maxUpload, optimized, publicUpload, storePdf, validPdf } from "@/lib/media-files";

export async function POST(request: NextRequest) {
  if (!await authorized(request,true)) return forbidden();
  if (Number(request.headers.get("content-length")) > maxUpload + 65536) return privateJson({error:"Maximum file size is 10 MB."},413);
  const form = await uploadForm(request);
  const file = form?.get("file"), use = form?.get("purpose");
  if (!(file instanceof File) || !file.size || file.size > maxUpload) return privateJson({error:"Choose a file up to 10 MB."},400);
  const pdf = file.type === "application/pdf";
  if ((use === "document" && !pdf) || (pdf && ["logo","thumbnail","profile","poster"].includes(String(use)))) {
    return privateJson({error:"Choose the correct file type for this field."},400);
  }
  const width = use === "logo" ? 512 : use === "thumbnail" ? 640 : use === "profile" || use === "poster" ? 1000 : 1920;
  const bytes = await (pdf ? validPdf(file) : optimized(file, width)).catch(()=>null);
  if (!bytes) return privateJson({error:"Choose a valid PDF, JPG, PNG or WebP. Active PDF content is not supported."},400);
  try {
    if (use === "document") {
      const key = await storePdf(bytes,"documents");
      return privateJson({media:{secureUrl:key}},201);
    }
    const format = pdf ? "pdf" : "webp";
    const {publicId,url} = await publicUpload(bytes,format);
    const media = await prisma.media.create({data:{
      publicId, url, secureUrl:url, format, resourceType:pdf?"raw":"image", bytes:bytes.length,
      altText:String(form?.get("altText") ?? "").slice(0,240),
    }});
    return privateJson({media},201);
  } catch {
    return privateJson({error:"Upload failed. Check storage settings and retry."},503);
  }
}
