import { z } from "zod";

export const areas = ["Education", "Healthcare", "Women Empowerment", "Community Development", "Environment", "Child Welfare", "Other"] as const;
const status = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
const order = z.coerce.number().int().min(0).max(2147483647);
const url = z.string().trim().max(2048).url().refine(value => {
  if (!URL.canParse(value)) return false;
  const u = new URL(value);
  return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.hostname.includes(".");
}, "Use a valid HTTP or HTTPS website.");
const optionalUrl = z.union([z.literal(""), url]).nullish();
export function storedFile(value: string, pdf = false) {
  if (/^\/uploads\/hemt-(?:public-)?\d+-[a-z0-9]+\.(jpg|jpeg|webp|png|gif|pdf)$/i.test(value)) {
    return pdf || !value.endsWith(".pdf");
  }
  try {
    const u = new URL(value);
    return u.origin === "https://res.cloudinary.com" && !u.username && !u.password &&
      /^\/[\w-]+\/(raw|image)\/upload\//.test(u.pathname) &&
      (pdf || (u.pathname.includes("/image/upload/") && !/\.pdf$/i.test(u.pathname)));
  } catch { return false; }
}
const officialKey = /^(local|cloud):documents\/[a-f0-9-]{36}\.pdf$/;
const image = z.string().trim().max(2048).refine(v => !v || storedFile(v), "Upload a supported image first.").nullish();

export const resourceSchema = z.object({
  title: z.string().trim().min(2).max(220),
  slug: z.string().regex(/^[a-z0-9-]+$/).max(220),
  type: z.string().trim().min(2).max(80),
  excerpt: z.string().max(3000).nullish(), content: z.string().optional(),
  documentUrl: z.union([z.string().regex(officialKey), z.string().regex(/^\/uploads\/[\w.-]+$/), optionalUrl]),
  featuredImage: image, category: z.string().trim().min(1).max(80).optional(),
  sortOrder: order.optional(), publishStatus: status,
}).superRefine((v, ctx) => {
  if (v.type !== "NGO_DOCUMENT") {
    if (v.documentUrl && officialKey.test(v.documentUrl)) ctx.addIssue({code:"custom",message:"Replace the official PDF before changing resource type."});
    return;
  }
  if ((v.publishStatus === "PUBLISHED" && !v.documentUrl) || (v.documentUrl && !officialKey.test(v.documentUrl) && !storedFile(v.documentUrl, true))) {
    ctx.addIssue({ code: "custom", path: ["documentUrl"], message: "Upload the official PDF before publishing." });
  }
});
export const teamMemberSchema = z.object({
  name: z.string().trim().min(2).max(120), role: z.string().trim().max(120).default(""),
  description: z.string().trim().max(1000).default(""), imageUrl: image,
  group: z.enum(["TEAM","BOARD","GEN_Z"]), featured: z.boolean().optional(),
  socialLinks: z.array(url).max(8).optional(), sortOrder: order.default(0), publishStatus: status,
}).refine(member => member.role.length >= 2 || (member.group === "GEN_Z" && !member.role),
  {path:["role"],message:"Enter a role of at least two characters."});
export const partnerSchema = z.object({
  name: z.string().trim().min(2).max(180),
  logoUrl: image, websiteUrl: optionalUrl,
  description: z.string().trim().max(1200),
  areas: z.array(z.enum(areas)).max(areas.length), project: z.string().trim().max(600).nullish(),
  impact: z.string().trim().max(400).nullish(), featured: z.boolean().default(false),
  sortOrder: order.default(0), active: z.boolean().default(false),
}).refine(v => !v.active || (v.logoUrl && v.description && v.areas.length), "Add a logo, description and at least one area before publishing.");

export const budgets = ["Under ₹5 lakh", "₹5–25 lakh", "₹25 lakh–1 crore", "Above ₹1 crore", "To be discussed"] as const;
export const enquirySchema = z.object({
  company: z.string().trim().min(2).max(180), website: url,
  contact: z.string().trim().min(2).max(120), designation: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(24).regex(/^\+?[\d ()-]+$/).refine(v => /^\d{10,15}$/.test(v.replace(/\D/g, "")), "Enter 10–15 digits."),
  budget: z.enum(["", ...budgets]).optional(),
  area: z.enum(areas), message: z.string().trim().min(10).max(5000),
  consent: z.literal("yes"), fax: z.literal("").optional(),
});
