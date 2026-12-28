import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  if (!await getAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Summarize in Postgres. Only the five rows rendered by the overview leave the database.
  const [overview] = await prisma.$queryRaw<unknown[]>`
    SELECT
      count(*)::int AS records,
      count(*) FILTER (WHERE status = 'PAID')::int AS paid,
      COALESCE(sum("amountPaise") FILTER (WHERE status = 'PAID'), 0)::double precision / 100.0 AS total,
      (SELECT count(*)::int FROM "Program" WHERE "deletedAt" IS NULL) AS programs,
      (SELECT COALESCE(json_agg(recent), '[]'::json)
       FROM (
         SELECT d.id, d."donorName" AS name, d."donorEmail" AS email, d."amountPaise" / 100.0 AS amount,
                COALESCE(c.title, 'General') AS program, d.status, d."paymentMode",
                'HEMT-' || upper(right(d.id, 8)) AS reference, d."paymentReference",
                d."donorPanLast4" AS "panLast4", COALESCE(d."donorPanEncrypted" <> '', false) AS "hasPan",
                d.anonymous, d."receiptNumber", d."receiptIssuedAt", d."receiptEmailedAt",
                to_char(d."createdAt", 'YYYY-MM-DD') AS date
         FROM "Donation" d LEFT JOIN "Cause" c ON c.id = d."causeId"
         WHERE d."deletedAt" IS NULL ORDER BY d."createdAt" DESC LIMIT 5
       ) recent) AS recent
    FROM "Donation" WHERE "deletedAt" IS NULL
  `;
  return NextResponse.json(overview, { headers: { "Cache-Control": "private, no-store" } });
}
