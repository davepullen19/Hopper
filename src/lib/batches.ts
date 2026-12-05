import type { BatchStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { allocateCode } from "@/lib/brewery-codes";
import type { NewBatchInput } from "@/lib/validations";

export const ACTIVE_BATCH_STATUSES: BatchStatus[] = [
  "PLANNED",
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
];

export function createPlannedBatch(companyId: string, input: NewBatchInput, db?: Prisma.TransactionClient): Promise<{ id: string }> {
  if (!db) return prisma.$transaction((tx) => createPlannedBatch(companyId, input, tx));
  return insertPlannedBatch(companyId, input, db);
}

async function insertPlannedBatch(companyId: string, { code, recipeId, productId, brewDate, plannedPackageDate, ...details }: NewBatchInput, db: Prisma.TransactionClient) {
  await validateBatchReferences(db, companyId, recipeId, productId);
  return db.batch.create({
    data: {
      ...details,
      vessel: details.vessel?.trim().toUpperCase() || null,
      companyId,
      code: code || await allocateCode(db, companyId, "batch"),
      recipeId: recipeId || null,
      productId: productId || null,
      brewDate: brewDate ? new Date(brewDate) : null,
      plannedPackageDate: plannedPackageDate ? new Date(plannedPackageDate) : null,
      status: "PLANNED",
      events: { create: { companyId, type: "CREATED", notes: "Batch created" } },
    },
    select: { id: true },
  });
}

export async function validateBatchReferences(
  db: Prisma.TransactionClient,
  companyId: string,
  recipeId?: string | null,
  productId?: string | null,
) {
  if (recipeId) await db.recipe.findUniqueOrThrow({ where: { id: recipeId, companyId } });
  if (productId) await db.product.findUniqueOrThrow({ where: { id: productId, companyId } });
}
