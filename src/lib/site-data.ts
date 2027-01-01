import { getAbout } from "@/lib/about-content";
import { getCampaigns } from "@/lib/campaigns";
import { publicNotification } from "@/lib/home-notification";
import { getGalleryPage } from "@/lib/gallery-page";
import { publicRead } from "@/lib/public-cache";
import { prisma } from "@/lib/prisma";

const published = { publishStatus: "PUBLISHED", deletedAt: null } as const;
const newest = { createdAt: "desc" } as const;
const summary = { id: true, title: true, slug: true, description: true } as const;

// Only return fields the public pages render. Never accept database filters from the client.
export async function getSiteData(section: string, query: URLSearchParams) {

  if (section === "about") return publicRead("about",getAbout);
  if (section === "gallery" && query.has("page")) return getGalleryPage(query);
  if (section === "home" || section === "notification" || section === "cause-list" || section === "cause-options") {
    const { causes, programs, events, notification } = await getCampaigns();
    if (section === "notification") return { notification: publicNotification(notification) };
    if (section === "home") return {
      total: causes.length, programs, events, causes: causes.slice(0, 6),
      notification: publicNotification(notification),
    };
    if (section === "cause-options") return causes.map(({ id, title }) => ({ id, title }));
    return causes.map(({ id, title, slug, description }) => ({ id, title, slug, description }));
  }

  // Never retain consent-sensitive stories. Cache list reads only, with no user-defined keys.
  if (section === "success-stories") return readSection(section, query);
  if (!["causes", "programs", "events", "resources", "documents", "csr-partners", "supporters", "team", "gallery"].includes(section)) return null;
  if (section === "team") {
    const requested = query.get("group");
    const group = requested === "BOARD" || requested === "GEN_Z" ? requested : "TEAM";
    const key = { TEAM:"team", BOARD:"board", GEN_Z:"gen-z" }[group];
    return publicRead(key, () => readSection(section, new URLSearchParams({group})));
  }
  const rows = await publicRead(section, () => readSection(section, new URLSearchParams()));
  const slug = query.get("slug");
  if (slug === null || !["causes", "programs", "events", "resources"].includes(section)) return rows;
  return rows?.filter((row) => "slug" in row && row.slug === slug) ?? [];
}

async function readSection(section: string, query: URLSearchParams) {
  const where = published;
  switch (section) {
    case "causes": {
      const causes = await prisma.cause.findMany({
        where, orderBy: newest,
        select: {
          ...summary, featuredImage: true, status: true, targetAmount: true, raisedAmount: true,
          location: true, content: true,
        },
      });
      if (!causes.length) return [];
      const totals = await prisma.donation.groupBy({
        by: ["causeId"],
        where: { causeId: { in: causes.map((cause) => cause.id) }, status: "PAID", deletedAt: null },
        _sum: { amountPaise: true },
      });
      const paidByCause = new Map(totals.map((row) => [row.causeId, row._sum.amountPaise ?? 0]));
      return causes.map((cause) => ({
        ...cause,
        raisedAmount: Number(cause.raisedAmount) + (paidByCause.get(cause.id) ?? 0) / 100,
      }));
    }
    case "programs":
      return prisma.program.findMany({
        where, orderBy: newest,
        select: { ...summary, objectives: true, activities: true, outcomes: true },
      });
    case "events":
      return prisma.event.findMany({
        where, orderBy: { startAt: "asc" },
        select: { ...summary, status: true, content: true, location: true, startAt: true, registrationUrl: true },
      });
    case "resources": {
      const rows = await prisma.resource.findMany({
        where, orderBy: newest,
        select: { id: true, title: true, slug: true, excerpt: true, type: true, content: true, documentUrl: true },
      });
      return rows.map(r=>r.type === "NGO_DOCUMENT" ? {...r,documentUrl:"/api/documents/"+r.id} : r);
    }
    case "documents": {
      const rows = await prisma.resource.findMany({
        where: { ...published, type: "NGO_DOCUMENT", documentUrl: { not: null } },
        orderBy: [{sortOrder:"asc"}, newest],
        select: { id:true, title:true, excerpt:true, category:true, featuredImage:true, updatedAt:true },
      });
      return rows.map(row=>({...row,documentUrl:"/api/documents/"+row.id}));
    }
    case "csr-partners":
      return prisma.partner.findMany({
        where: { isCsr:true, active:true, deletedAt:null },
        orderBy: [{featured:"desc"},{sortOrder:"asc"},{name:"asc"}],
        select: {id:true,name:true,logoUrl:true,websiteUrl:true,description:true,featured:true,areas:true,project:true,impact:true},
      });
    case "supporters":
      return prisma.partner.findMany({
        where: { active: true, isCsr:false, deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, websiteUrl: true, logoUrl: true },
      });
    case "team":
      return prisma.teamMember.findMany({
        where: { ...published, group: query.get("group") ?? "TEAM" },
        orderBy: [{ featured:"desc" }, { sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, featured:true, socialLinks:true, role: true, description: true, imageUrl: true },
      });
    case "success-stories": {
      const stories = await prisma.successStory.findMany({
        where: { ...published, consentConfirmed: true },
        orderBy: newest,
        select: {
          id: true, name: true, illness: true, treatmentStatus: true, summary: true,
          imageUrl: true, detailPdfUrl: true,
        },
      });
      return stories.map(({ detailPdfUrl, ...story }) => ({ ...story, hasDetails: Boolean(detailPdfUrl) }));
    }
    case "gallery":
      return prisma.gallery.findMany({
        where: published, orderBy: newest,
        select: {
          id: true, title: true, description: true,
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
            select: {
              id: true, title: true, url: true, thumbnailUrl: true, altText: true,
              type: true, cause: { select: { title: true } },
            },
          },
        },
      });
    default:
      return null;
  }
}
