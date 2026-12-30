import sharp from "sharp";
import type { PDFiumLibrary } from "@hyzyla/pdfium";

let loading: Promise<PDFiumLibrary> | undefined;
function pdfium() {
  return loading ??= import("@hyzyla/pdfium").then(m => m.PDFiumLibrary.init());
}
export async function pageCount(bytes: Buffer) {
  const doc = await (await pdfium()).loadDocument(bytes);
  try { return doc.getPageCount(); } finally { doc.destroy(); }
}

// Only called after the document route checks publication. Keys include the CMS revision.
function byteCache<T>(maxBytes:number, size:(item:T)=>number) {
  const cache = new Map<string, T>();
  const pending = new Map<string, Promise<T>>();
  let used = 0;
  return async (key:string, load:()=>Promise<T>) => {
    const hit = cache.get(key) ?? pending.get(key);
    if (hit) return hit;
    const result = load();
    pending.set(key,result);
    try {
      const item = await result;
      if (size(item) > maxBytes) return item;
      cache.set(key,item);
      used += size(item);
      for (const [old,entry] of cache) {
        if (used <= maxBytes && cache.size <= 80) break;
        cache.delete(old);
        used -= size(entry);
      }
      return item;
    } finally { pending.delete(key); }
  };
}

// Reuse a small certificate across its thumbnail, preview pages and download.
export const publishedPdf = byteCache<Buffer>(8 * 1024 * 1024, bytes=>bytes.length);
const renderedPage = byteCache<{data:Buffer;pages:number}>(16 * 1024 * 1024, item=>item.data.length);

export function preview(key:string, load:()=>Promise<Buffer>, page:number, small:boolean) {
  return renderedPage(key,()=>render(load,page,small));
}
async function render(load:()=>Promise<Buffer>, page:number, small:boolean) {
  const [lib,bytes] = await Promise.all([pdfium(),load()]);
  const doc = await lib.loadDocument(bytes);
  try {
    const pages = doc.getPageCount();
    if (page > pages) throw new RangeError("Invalid page");
    const sheet = doc.getPage(page-1);
    const {originalWidth:w, originalHeight:h} = sheet.getOriginalSize();
    const scale = Math.min((small ? 440 : 1580)/w,(small ? 610 : 2180)/h);
    if (!(w>0 && h>0 && Number.isFinite(scale))) throw new Error("Invalid page dimensions");
    const image = await sheet.render({scale,render:async ({width,height,data})=>
      sharp(data,{raw:{width,height,channels:4}}).webp({quality:small?76:90}).toBuffer()
    });
    return { data:Buffer.from(image.data),pages };
  } finally { doc.destroy(); }
}
