-- Order-level F-Gas verification (EU 2024/573): guest / not-yet-certified
-- buyers reserve an F-Gas order and prove certification for it (upload or
-- WhatsApp); dispatch and the invoice wait for an admin decision.
-- Additive and idempotent: new enum, nullable columns, two indexes. The live
-- app ignores columns it doesn't know, so this is safe before the deploy.
-- Apply: npx prisma db execute --file prisma/sql/2026-12-06_order_fgas_verification.sql
-- (NOT prisma db push / migrate — see prisma/sql/2026-10-14_* for why.)

DO $$ BEGIN
  CREATE TYPE "FgasOrderStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasVerificationStatus" "FgasOrderStatus";
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasVerificationMethod" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasCertificateNumber" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasCertificatePath" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasCertificateMime" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasCertificateName" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasVerifiedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasVerifiedBy" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasUploadToken" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fgasDeclarationAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Order_fgasUploadToken_key" ON "Order"("fgasUploadToken");
CREATE INDEX IF NOT EXISTS "Order_fgasVerificationStatus_idx" ON "Order"("fgasVerificationStatus");
