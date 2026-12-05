BEGIN;

-- CreateEnum
CREATE TYPE "LeadStage" AS ENUM ('PROSPECT', 'CONTACTED', 'AWAITING_FIRST_ORDER', 'WON', 'CLOSED');

-- CreateEnum
CREATE TYPE "LeadActivityType" AS ENUM ('VISIT', 'CALL', 'EMAIL', 'SAMPLE', 'NOTE');

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "organisationEmail" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "preferredContactTime" TEXT,
    "notes" TEXT,
    "stage" "LeadStage" NOT NULL DEFAULT 'PROSPECT',
    "ownerId" TEXT,
    "nextAction" TEXT,
    "nextDueDate" DATE,
    "customerId" TEXT,
    "sourceRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadActivity" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "authorId" TEXT,
    "type" "LeadActivityType" NOT NULL,
    "notes" TEXT NOT NULL,
    "occurredOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lead_companyId_stage_nextDueDate_idx" ON "Lead"("companyId", "stage", "nextDueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_companyId_sourceRef_key" ON "Lead"("companyId", "sourceRef");

-- CreateIndex
CREATE INDEX "LeadActivity_leadId_occurredOn_idx" ON "LeadActivity"("leadId", "occurredOn");

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadActivity" ADD CONSTRAINT "LeadActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadActivity" ADD CONSTRAINT "LeadActivity_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
