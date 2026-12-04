import type { BatchStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { BatchInput } from "@/lib/validations";

export const ACTIVE_BATCH_STATUSES: BatchStatus[] = [
  "PLANNED",
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
];

export function createPlannedBatch({ recipeId, productId, brewDate, ...details }: BatchInput) {
  return prisma.batch.create({
    data: {
      ...details,
      recipeId: recipeId || null,
      productId: productId || null,
      brewDate: brewDate ? new Date(brewDate) : null,
      status: "PLANNED",
      events: { create: { type: "CREATED", notes: "Batch created" } },
    },
    select: { id: true },
  });
}
