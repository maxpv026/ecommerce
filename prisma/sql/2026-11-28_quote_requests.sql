-- B2B quote requests for products that are not on the shelf
-- ("Available on order · 14+ days" → RequestQuoteModal → lib/actions/quotes
-- requestQuote). Out-of-stock products can no longer go in the cart.
--
-- Additive only, and safe to re-run. Applied with
--   npx prisma db execute --file prisma/sql/2026-11-28_quote_requests.sql
-- (never `db push`: it would drop the hand-made pgvector index).
--
-- Rollback, if ever needed:
--   DROP TABLE IF EXISTS "QuoteRequest";
--   DROP TYPE IF EXISTS "QuoteRequestStatus";

DO $$ BEGIN
  CREATE TYPE "QuoteRequestStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "QuoteRequest" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" "QuoteRequestStatus" NOT NULL DEFAULT 'NEW',
    "userId" TEXT,
    "productId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "pricePerKg" DOUBLE PRECISION NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL,
    "priceEstimated" BOOLEAN NOT NULL DEFAULT false,
    "estimatedTotal" DECIMAL(12,2),
    "leadTimeDays" INTEGER NOT NULL DEFAULT 14,
    "companyName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "vatNumber" TEXT,
    "comment" TEXT,
    "locale" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "QuoteRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "QuoteRequest_reference_key" ON "QuoteRequest"("reference");
CREATE INDEX IF NOT EXISTS "QuoteRequest_createdAt_idx" ON "QuoteRequest"("createdAt");
CREATE INDEX IF NOT EXISTS "QuoteRequest_email_createdAt_idx" ON "QuoteRequest"("email", "createdAt");
CREATE INDEX IF NOT EXISTS "QuoteRequest_productId_idx" ON "QuoteRequest"("productId");

DO $$ BEGIN
  ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
