-- Add 80G receipt issue/email metadata to donations
ALTER TABLE "Donation"
  ADD COLUMN IF NOT EXISTS "receiptIssuedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "receiptEmailedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "receiptFinancialYear" TEXT;
