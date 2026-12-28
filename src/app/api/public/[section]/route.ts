import { getSiteData } from "@/lib/site-data";

export async function GET(request: Request, { params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  try {
    const data = await getSiteData(section, new URL(request.url).searchParams);
    if (!data) return Response.json({ error: "Unknown section" }, { status: 404 });
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Content unavailable" }, { status: 503 });
  }
}
