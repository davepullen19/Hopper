BEGIN;

-- CreateEnum
CREATE TYPE "ContainerStatus" AS ENUM ('EMPTY', 'FILLED', 'IN_TRADE');

-- CreateEnum
CREATE TYPE "ContainerEventType" AS ENUM ('FILLED', 'DISPATCHED', 'RETURNED');

-- CreateTable
CREATE TABLE "Container" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "packageType" "PackageType" NOT NULL,
    "status" "ContainerStatus" NOT NULL DEFAULT 'EMPTY',
    "lotId" TEXT,

    CONSTRAINT "Container_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContainerEvent" (
    "id" TEXT NOT NULL,
    "containerId" TEXT NOT NULL,
    "type" "ContainerEventType" NOT NULL,
    "lotId" TEXT NOT NULL,
    "dispatchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContainerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Container_companyId_status_idx" ON "Container"("companyId", "status");

-- CreateIndex
CREATE INDEX "Container_lotId_status_idx" ON "Container"("lotId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Container_companyId_code_key" ON "Container"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ContainerEvent_dispatchId_key" ON "ContainerEvent"("dispatchId");

-- CreateIndex
CREATE INDEX "ContainerEvent_containerId_createdAt_idx" ON "ContainerEvent"("containerId", "createdAt");

-- CreateIndex
CREATE INDEX "ContainerEvent_lotId_type_idx" ON "ContainerEvent"("lotId", "type");

-- AddForeignKey
ALTER TABLE "Container" ADD CONSTRAINT "Container_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Container" ADD CONSTRAINT "Container_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContainerEvent" ADD CONSTRAINT "ContainerEvent_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "Container"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContainerEvent" ADD CONSTRAINT "ContainerEvent_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContainerEvent" ADD CONSTRAINT "ContainerEvent_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "DispatchLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
