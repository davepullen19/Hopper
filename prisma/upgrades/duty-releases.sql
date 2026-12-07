ALTER TABLE "StockMovement" ADD COLUMN IF NOT EXISTS "dutyInputs" JSONB;
ALTER TABLE "DispatchLot" ADD COLUMN IF NOT EXISTS "dutyReview" JSONB;

CREATE TABLE IF NOT EXISTS "DutyReturn" (
  "companyId" TEXT NOT NULL REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "month" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "reviewedBy" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "filedAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "filingReference" TEXT,
  PRIMARY KEY ("companyId", "month")
);
