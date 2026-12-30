import { prisma } from "@/lib/prisma";
import { readPdf } from "@/lib/media-files";
import { preview, publishedPdf } from "@/lib/pdf-preview";

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  const item = await prisma.resource.findFirst({
    where:{ id,type:"NGO_DOCUMENT",publishStatus:"PUBLISHED",deletedAt:null },
    select:{documentUrl:true,slug:true,updatedAt:true},
  });
  if (!item?.documentUrl) return new Response(null,{status:404});
  const key = item.documentUrl, query = new URL(request.url).searchParams;
  const version = id + "-" + item.updatedAt.valueOf();
  const load = () => publishedPdf(version,()=>readPdf(key,"documents"));
  const headers = new Headers({"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-cache"});
  try {
    if (query.has("page") || query.has("thumbnail")) {
      const small = query.has("thumbnail");
      const page = small ? 1 : Number(query.get("page"));
      if (!Number.isSafeInteger(page) || page < 1) return new Response(null,{status:400});
      const tag = '"' + version + "-" + (small ? "thumb" : page) + '"';
      headers.set("ETag",tag);
      if (request.headers.get("if-none-match") === tag) return new Response(null,{status:304,headers});
      const rendered = await preview(tag,load,page,small);
      headers.set("Content-Type","image/webp");
      headers.set("X-Page-Count",String(rendered.pages));
      return new Response(new Uint8Array(rendered.data),{headers});
    }
    const bytes = await load();
    headers.set("Content-Type","application/pdf");
    headers.set("Content-Disposition",(query.has("download") ? "attachment" : "inline")+'; filename="'+item.slug.replace(/[^a-z0-9-]/gi,"-")+'.pdf"');
    return new Response(new Uint8Array(bytes),{headers});
  } catch (error) {
    return new Response("Document unavailable.",{status:error instanceof RangeError ? 404 : 502});
  }
}
