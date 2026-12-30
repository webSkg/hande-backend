import { prisma } from "@/lib/prisma";
import { publicRead } from "@/lib/public-cache";

const PAGE_SIZE = 9;

function positiveInt(value: string | null, fallback: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

export function getGalleryPage(query: URLSearchParams) {
  const page = positiveInt(query.get("page"), 1);
  const limit = Math.min(positiveInt(query.get("limit"), PAGE_SIZE), PAGE_SIZE);
  const cause = query.get("cause") || "all";
  const photosOnly = query.get("photos") === "1";
  const read = () => readPage(page, limit, cause, photosOnly);

  // Share the common initial read. Never store arbitrary filter keys in the cache.
  return page === 1 && limit === PAGE_SIZE && cause === "all" && !photosOnly
    ? publicRead("gallery-page", read)
    : read();
}

async function readPage(page: number, limit: number, cause: string, photosOnly: boolean) {
  // Count and order compact IDs in one snapshot. Load URLs, captions and descriptions
  // only for the selected page. The photo number skips videos in the full-screen viewer.
  const [result] = await prisma.$queryRaw<{
    total: number; photoTotal: number; page: number; pages: number;
    causes: { id: string; title: string | null }[]; items: unknown[];
  }[]>`
    WITH visible AS (
      SELECT i.id, i."galleryId", g."createdAt", i."sortOrder", i.type,
             COALESCE(c.id, 'none') AS "causeId", btrim(c.title) AS "causeTitle"
      FROM "GalleryItem" i
      JOIN "Gallery" g ON g.id = i."galleryId"
      LEFT JOIN "Cause" c ON c.id = i."causeId" AND c."deletedAt" IS NULL
        AND c."publishStatus" = 'PUBLISHED' AND btrim(c.title) <> ''
      WHERE i."deletedAt" IS NULL AND g."deletedAt" IS NULL AND g."publishStatus" = 'PUBLISHED'
    ), matching AS (
      SELECT * FROM visible
      WHERE (${cause}::text = 'all' OR "causeId" = ${cause})
        AND (NOT ${photosOnly} OR type <> 'VIDEO')
    ), counts AS (
      SELECT count(*)::int AS total, count(*) FILTER (WHERE type <> 'VIDEO')::int AS "photoTotal",
             GREATEST(1, ceil(count(*)::numeric / ${limit})::int) AS pages
      FROM matching
    ), bounds AS (
      SELECT *, LEAST(${page}::bigint, pages)::int AS page FROM counts
    ), batch AS (
      SELECT *, count(*) FILTER (WHERE type <> 'VIDEO') OVER (
        ORDER BY "createdAt" DESC, "galleryId", "sortOrder", id
      ) AS "photoNumber"
      FROM matching
      ORDER BY "createdAt" DESC, "galleryId", "sortOrder", id
      LIMIT ${limit} OFFSET (SELECT (page - 1) * ${limit} FROM bounds)
    )
    SELECT bounds.*,
      COALESCE((SELECT json_agg(options ORDER BY title, id) FROM (
        SELECT DISTINCT "causeId" AS id, "causeTitle" AS title FROM visible
      ) options), '[]') AS causes,
      COALESCE((SELECT json_agg(json_build_object(
        'id', i.id, 'title', i.title, 'type', i.type, 'url', i.url, 'altText', i."altText",
        'thumbnailUrl', i."thumbnailUrl", 'causeId', b."causeId", 'causeTitle', b."causeTitle",
        'galleryTitle', g.title, 'galleryDescription', g.description, 'photoNumber', b."photoNumber"
      ) ORDER BY b."createdAt" DESC, b."galleryId", b."sortOrder", b.id)
      FROM batch b JOIN "GalleryItem" i ON i.id = b.id JOIN "Gallery" g ON g.id = b."galleryId"
      ), '[]') AS items
    FROM bounds
  `;
  return { ...result, limit };
}
