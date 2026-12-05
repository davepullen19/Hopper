BEGIN;

-- The pre-upgrade database had one global set of brewery records.
ALTER TABLE "Product" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Recipe" ADD COLUMN "companyId" TEXT;
ALTER TABLE "RecipeIngredient" ADD COLUMN "companyId" TEXT;
ALTER TABLE "InventoryItem" ADD COLUMN "companyId" TEXT;
ALTER TABLE "StockMovement" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Batch" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Tank" ADD COLUMN "companyId" TEXT;
ALTER TABLE "DutyRecord" ADD COLUMN "companyId" TEXT;
ALTER TABLE "BatchEvent" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Customer" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Order" ADD COLUMN "companyId" TEXT;
ALTER TABLE "OrderLineItem" ADD COLUMN "companyId" TEXT;
ALTER TABLE "DispatchLot" ADD COLUMN "companyId" TEXT;
ALTER TABLE "BreweryCodeSettings" ADD COLUMN "companyId" TEXT;
ALTER TABLE "BreweryCodeSequence" ADD COLUMN "companyId" TEXT;

ALTER TABLE "Company" ADD COLUMN "legacyTankLabels" BOOLEAN NOT NULL DEFAULT false;

DO $$
DECLARE
  legacy_company TEXT;
BEGIN
  IF (SELECT count(*) FROM "Company") > 1 THEN
    RAISE EXCEPTION 'Multiple company profiles exist. Assign legacy data explicitly before upgrading.';
  END IF;
  SELECT id INTO legacy_company FROM "Company";
  IF legacy_company IS NULL THEN
    legacy_company := 'legacy-brewery';
    INSERT INTO "Company" (id, name, "updatedAt") VALUES (legacy_company, 'Brewery', CURRENT_TIMESTAMP);
  END IF;
  UPDATE "Company" SET "legacyTankLabels" = true WHERE id = legacy_company;
  UPDATE "User" SET "companyId" = legacy_company WHERE "companyId" IS NULL;
  UPDATE "Product" SET "companyId" = legacy_company;
  UPDATE "Recipe" SET "companyId" = legacy_company;
  UPDATE "RecipeIngredient" SET "companyId" = legacy_company;
  UPDATE "InventoryItem" SET "companyId" = legacy_company;
  UPDATE "StockMovement" SET "companyId" = legacy_company;
  UPDATE "Batch" SET "companyId" = legacy_company;
  UPDATE "Tank" SET "companyId" = legacy_company;
  UPDATE "DutyRecord" SET "companyId" = legacy_company;
  UPDATE "BatchEvent" SET "companyId" = legacy_company;
  UPDATE "Customer" SET "companyId" = legacy_company;
  UPDATE "Order" SET "companyId" = legacy_company;
  UPDATE "OrderLineItem" SET "companyId" = legacy_company;
  UPDATE "DispatchLot" SET "companyId" = legacy_company;
  UPDATE "BreweryCodeSettings" SET "companyId" = legacy_company;
  UPDATE "BreweryCodeSequence" SET "companyId" = legacy_company;
END $$;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_companyId_fkey";

-- DropIndex
DROP INDEX "Product_sku_key";

-- DropIndex
DROP INDEX "Batch_code_key";

-- DropIndex
DROP INDEX "Order_orderNumber_key";

-- AlterTable
ALTER TABLE "Product" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Recipe" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "RecipeIngredient" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "InventoryItem" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "StockMovement" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Batch" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Tank" DROP CONSTRAINT "Tank_pkey",
ALTER COLUMN "companyId" SET NOT NULL,
ADD CONSTRAINT "Tank_pkey" PRIMARY KEY ("companyId", "code");

-- AlterTable
ALTER TABLE "DutyRecord" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "BatchEvent" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Customer" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Order" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "OrderLineItem" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "DispatchLot" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "companyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "BreweryCodeSettings" DROP CONSTRAINT "BreweryCodeSettings_pkey",
DROP COLUMN "id",
ALTER COLUMN "companyId" SET NOT NULL,
ADD CONSTRAINT "BreweryCodeSettings_pkey" PRIMARY KEY ("companyId");

-- AlterTable
ALTER TABLE "BreweryCodeSequence" DROP CONSTRAINT "BreweryCodeSequence_pkey",
ALTER COLUMN "companyId" SET NOT NULL,
ADD CONSTRAINT "BreweryCodeSequence_pkey" PRIMARY KEY ("companyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Product_companyId_sku_key" ON "Product"("companyId", "sku");

-- CreateIndex
CREATE INDEX "Recipe_companyId_idx" ON "Recipe"("companyId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_companyId_idx" ON "RecipeIngredient"("companyId");

-- CreateIndex
CREATE INDEX "InventoryItem_companyId_idx" ON "InventoryItem"("companyId");

-- CreateIndex
CREATE INDEX "StockMovement_companyId_idx" ON "StockMovement"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Batch_companyId_code_key" ON "Batch"("companyId", "code");

-- CreateIndex
CREATE INDEX "DutyRecord_companyId_idx" ON "DutyRecord"("companyId");

-- CreateIndex
CREATE INDEX "BatchEvent_companyId_idx" ON "BatchEvent"("companyId");

-- CreateIndex
CREATE INDEX "Customer_companyId_idx" ON "Customer"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_companyId_orderNumber_key" ON "Order"("companyId", "orderNumber");

-- CreateIndex
CREATE INDEX "OrderLineItem_companyId_idx" ON "OrderLineItem"("companyId");

-- CreateIndex
CREATE INDEX "DispatchLot_companyId_idx" ON "DispatchLot"("companyId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tank" ADD CONSTRAINT "Tank_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DutyRecord" ADD CONSTRAINT "DutyRecord_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BatchEvent" ADD CONSTRAINT "BatchEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLineItem" ADD CONSTRAINT "OrderLineItem_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchLot" ADD CONSTRAINT "DispatchLot_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BreweryCodeSettings" ADD CONSTRAINT "BreweryCodeSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BreweryCodeSequence" ADD CONSTRAINT "BreweryCodeSequence_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
