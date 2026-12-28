import { readFile } from "node:fs/promises";
import path from "node:path";

const mediaTypes: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
};

// Next.js indexes public files at startup. Serve later local uploads immediately.
export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const match = /^hemt-(?:public-)?\d+-[a-z0-9]+\.(jpg|png|gif|webp|pdf)$/.exec(filename);
  if (!match) return new Response(null, { status: 404 });

  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "uploads", filename));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mediaTypes[match[1]],
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response(null, { status: 404 });
    throw error;
  }
}
