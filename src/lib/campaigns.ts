import { prisma } from "@/lib/prisma";
import { publicRead } from "@/lib/public-cache";
import { notificationKey } from "@/lib/home-notification";

type Card = {
  id: string; title: string; slug: string; description: string; featuredImage: string | null;
  status: string; targetAmount: string; raisedAmount: number;
};
type Campaigns = { programs: number; events: number; causes: Card[]; notification: unknown };

// One PostgreSQL round trip for the public counters, cards and all paid amounts.
// The donation picker and campaign directory reuse the same published snapshot.
export function getCampaigns() {
  return publicRead("campaigns", async () => {
    const [snapshot] = await prisma.$queryRaw<Campaigns[]>`
      SELECT
        (SELECT "value" FROM "SiteSetting" WHERE "key" = ${notificationKey}) AS notification,
        (SELECT count(*)::int FROM "Program"
         WHERE "publishStatus" = 'PUBLISHED' AND "deletedAt" IS NULL) AS programs,
        (SELECT count(*)::int FROM "Event"
         WHERE "publishStatus" = 'PUBLISHED' AND "deletedAt" IS NULL) AS events,
        COALESCE(json_agg(json_build_object(
          'id', c.id, 'title', c.title, 'slug', c.slug, 'description', c.description,
          'featuredImage', c."featuredImage", 'status', c.status,
          'targetAmount', c."targetAmount"::text,
          'raisedAmount', c."raisedAmount" + COALESCE(paid.paise, 0) / 100.0
        ) ORDER BY c."createdAt" DESC), '[]'::json) AS causes
      FROM "Cause" c
      LEFT JOIN (
        SELECT "causeId", sum("amountPaise") AS paise
        FROM "Donation"
        WHERE "status" = 'PAID' AND "deletedAt" IS NULL AND "causeId" IS NOT NULL
        GROUP BY "causeId"
      ) paid ON paid."causeId" = c.id
      WHERE c."publishStatus" = 'PUBLISHED' AND c."deletedAt" IS NULL
    `;
    return snapshot;
  });
}
