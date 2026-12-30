import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});
const cloud = (process.env.HEMT_LOCAL_UPLOADS ?? (process.env.NODE_ENV === "development" ? "1" : "0")) !== "1" && [
  process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET,
].every(value => value && value !== "replace");

export const maxUpload = 10 * 1024 * 1024;
// Enforce the limit on streamed requests too, including those forwarded by a proxy.
export async function uploadForm(request:Request) {
  const limit = maxUpload + 65536;
  const type = request.headers.get("content-type") || "";
  if (!request.body || !/^multipart\/form-data;/i.test(type)) return null;
  if (Number(request.headers.get("content-length")) > limit) return null;
  let size = 0;
  const bounded = request.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,controller) {
      size += chunk.byteLength;
      if (size > limit) throw new RangeError("File too large");
      controller.enqueue(chunk);
    },
  }));
  return new Response(bounded,{headers:{"Content-Type":type}}).formData().catch(()=>null);
}
export function pdfBytes(bytes: Buffer) {
  return bytes.subarray(0, 5).toString() === "%PDF-" && bytes.subarray(-1024).includes("%%EOF");
}
export async function validPdf(file: File) {
  if (file.type !== "application/pdf" || !/\.pdf$/i.test(file.name) || file.size > maxUpload || !file.size) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!pdfBytes(bytes)) return null;
  // Reject common active content and require a readable document, including proposals.
  if (/\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|OpenAction)\b/i.test(bytes.toString("latin1"))) return null;
  const {pageCount} = await import("@/lib/pdf-preview");
  return await pageCount(bytes).catch(()=>0) ? bytes : null;
}
export async function optimized(file: File, width: number) {
  const allowed: Record<string,string> = { "image/jpeg":"jpeg", "image/png":"png", "image/webp":"webp" };
  if (!allowed[file.type]) return null;
  const image = sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels: 32000000});
  const meta = await image.metadata();
  if (meta.format !== allowed[file.type] || (meta.pages ?? 1) > 1) return null;
  return image.rotate().resize({width, height: width * 2, fit:"inside", withoutEnlargement:true}).webp({quality:85}).toBuffer();
}

function upload(bytes: Buffer, id: string, resource: "image" | "raw", restricted: boolean) {
  return new Promise<string>((resolve,reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id:id, resource_type:resource, type: restricted ? "authenticated" : "upload", overwrite:false,
    }, (err,result) => err || !result ? reject(err ?? new Error("No response")) : resolve(result.secure_url));
    stream.on("error",reject);
    stream.end(bytes);
  });
}

export async function publicUpload(bytes: Buffer, extension: "pdf" | "webp") {
  const name = "hemt-public-" + Date.now() + "-" + randomUUID().slice(0,8);
  const filename = name + "." + extension;
  if (cloud) {
    const publicId = "hemt/public-documents/" + (extension === "pdf" ? filename : name);
    return { publicId, url: await upload(bytes, publicId, extension === "pdf" ? "raw" : "image", false) };
  }
  const dir = path.join(process.cwd(),"public","uploads");
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,filename),bytes,{flag:"wx"});
  return { publicId:name, url:"/uploads/" + filename };
}

type Folder = "proposals" | "documents";
function privatePath(key:string, folder:Folder) {
  if (!new RegExp("^local:" + folder + "/[a-f0-9-]{36}\\.pdf$").test(key)) throw new Error("Invalid private key");
  return path.join(process.cwd(),"private",key.slice(6));
}
export async function storePdf(bytes: Buffer, folder:Folder) {
  const name = folder + "/" + randomUUID() + ".pdf";
  if (cloud) {
    await upload(bytes,"hemt/" + name,"raw",true);
    return "cloud:" + name;
  }
  const key = "local:" + name;
  const file = privatePath(key,folder);
  await mkdir(path.dirname(file),{recursive:true,mode:0o700});
  await writeFile(file,bytes,{flag:"wx",mode:0o600});
  return key;
}

export async function removePdf(key:string,folder:Folder) {
  if (key.startsWith("local:")) return unlink(privatePath(key,folder));
  if (key.startsWith("cloud:"+folder+"/")) await cloudinary.uploader.destroy("hemt/"+key.slice(6),{resource_type:"raw",type:"authenticated"});
}

async function remote(url: string) {
  const endpoint = new URL(url);
  if (endpoint.origin !== "https://res.cloudinary.com" || endpoint.username || endpoint.password) throw new Error("Invalid media host");
  const r = await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  const limit = 32 * 1024 * 1024;
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit) throw new Error("Media unavailable");
  const reader = r.body.getReader(), parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) { await reader.cancel(); throw new Error("File too large"); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export async function readPdf(key:string,folder:Folder) {
  if (key.startsWith("local:")) return readFile(privatePath(key,folder));
  if (new RegExp("^cloud:" + folder + "/[a-f0-9-]{36}\\.pdf$").test(key)) {
    const url = cloudinary.url("hemt/"+key.slice(6),{type:"authenticated",resource_type:"raw",secure:true,sign_url:true});
    return remote(url);
  }
  if (folder !== "documents") throw new Error("Unknown private key");
  // Before the CMS upgrade, certificates could also be stored as scanned images.
  const bytes = /^\/uploads\/[\w-]+\.(pdf|png|jpg|webp|jpeg|gif)$/i.test(key)
    ? await readFile(path.join(process.cwd(),"public",key))
    : await remote(key);
  if (pdfBytes(bytes)) return bytes;
  const {data,info} = await sharp(bytes, {limitInputPixels:32000000}).rotate().flatten({background:"white"}).jpeg().toBuffer({resolveWithObject:true});
  const {default: PDFDocument} = await import("pdfkit");
  const doc = new PDFDocument({size:[info.width,info.height],margin:0});
  return new Promise<Buffer>((resolve,reject) => {
    const chunks:Buffer[] = [];
    doc.on("data",chunk=>chunks.push(chunk)).on("error",reject).on("end",()=>resolve(Buffer.concat(chunks)));
    doc.image(data,0,0); doc.end();
  });
}
