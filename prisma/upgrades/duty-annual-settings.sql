CREATE TABLE IF NOT EXISTS "DutyProductionYear" (
  "companyId" TEXT NOT NULL REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "year" INTEGER NOT NULL,
  "previousActualHl" DECIMAL(65,30) NOT NULL,
  "currentEstimateHl" DECIMAL(65,30) NOT NULL,
  "claimRelief" BOOLEAN NOT NULL,
  "verifiedRates" JSONB,
  "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "confirmedBy" TEXT NOT NULL,
  PRIMARY KEY ("companyId", "year")
);

CREATE TABLE IF NOT EXISTS "DutyRegistration" (
  "companyId" TEXT PRIMARY KEY REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "appaId" TEXT,
  "brewerAccount" TEXT,
  "dutyReference" TEXT,
  "vatNumber" TEXT
);
