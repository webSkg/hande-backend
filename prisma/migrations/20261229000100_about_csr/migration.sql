-- Additive migration. Existing supporters are not automatically CSR partners.
ALTER TABLE "Resource"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'Registration',
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "TeamMember"
  ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "socialLinks" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Partner"
  ADD COLUMN "isCsr" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "project" TEXT,
  ADD COLUMN "impact" TEXT;
CREATE TYPE "CsrStatus" AS ENUM ('NEW','CONTACTED','IN_DISCUSSION','APPROVED','REJECTED');
CREATE TABLE "CsrEnquiry" (
  "id" TEXT PRIMARY KEY, "company" TEXT NOT NULL, "website" TEXT NOT NULL,
  "contact" TEXT NOT NULL, "designation" TEXT NOT NULL, "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL, "budget" TEXT, "area" TEXT NOT NULL, "message" TEXT NOT NULL,
  "proposalKey" TEXT, "consentAt" TIMESTAMP(3) NOT NULL,
  "status" "CsrStatus" NOT NULL DEFAULT 'NEW', "notes" TEXT NOT NULL DEFAULT '',
  "fingerprint" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Resource_type_publishStatus_deletedAt_sortOrder_idx" ON "Resource"("type","publishStatus","deletedAt","sortOrder");
CREATE INDEX "Partner_isCsr_active_deletedAt_sortOrder_idx" ON "Partner"("isCsr","active","deletedAt","sortOrder");
CREATE INDEX "CsrEnquiry_status_createdAt_idx" ON "CsrEnquiry"("status","createdAt");
CREATE INDEX "CsrEnquiry_createdAt_idx" ON "CsrEnquiry"("createdAt");
CREATE INDEX "CsrEnquiry_email_createdAt_idx" ON "CsrEnquiry"("email","createdAt");
CREATE INDEX "CsrEnquiry_fingerprint_createdAt_idx" ON "CsrEnquiry"("fingerprint","createdAt");

-- Never substitute a placeholder document for a verified PDF.
INSERT INTO "Resource" ("id","title","slug","type","category","sortOrder","excerpt","publishStatus","updatedAt")
SELECT 'hemt-doc-' || d.slug,d.title,d.slug,'NGO_DOCUMENT',d.category,d.ord,d.description,'DRAFT',CURRENT_TIMESTAMP
FROM (VALUES
 ('pan-card','PAN Card','Tax identification',20,'Permanent Account Number card for Health and Educational Management Trust.'),
 ('ngo-darpan','NGO Darpan Registration Certificate','Registration',30,'HEMT registration on the NGO Darpan portal.')
) AS d(slug,title,category,ord,description)
WHERE NOT EXISTS (SELECT 1 FROM "Resource" r WHERE lower(r."title")=lower(d.title) OR r."slug"=d.slug)
ON CONFLICT DO NOTHING;
