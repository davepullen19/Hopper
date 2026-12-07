import { logBatchActivity, type ActivityActor } from "@/lib/user-activity";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordMovement } from "@/lib/inventory";

export class BatchIngredientsBlocked extends Error {}

/** Deduct the recipe quantities scaled to this batch, once per batch. */
export function recordBatchIngredients(companyId: string, batchId: string, actor: ActivityActor) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.findUniqueOrThrow({
      where: { companyId, id: batchId },
      include: { recipe: { include: { ingredients: true } } },
    });
    if (batch.emptiedAt || batch.status === "COMPLETE" || batch.status === "DUMPED") {
      throw new BatchIngredientsBlocked("This batch is closed.");
    }
    const alreadyRecorded = await tx.batchEvent.findFirst({
      where: { companyId, batchId, type: "INGREDIENT_CONSUMED" },
      select: { id: true },
    });
    if (alreadyRecorded) return;
    if (!batch.recipe)
      throw new BatchIngredientsBlocked("Batch has no linked recipe to consume from.");
    const ingredients = batch.recipe.ingredients;
    if (ingredients.length === 0)
      throw new BatchIngredientsBlocked("Recipe has no ingredients.");
    const scale =
      batch.recipe.targetBatchVolume > 0
        ? batch.plannedVolume / batch.recipe.targetBatchVolume
        : 1;
    const consumed: { itemId: string; quantity: number }[] = [];
    for (const ing of ingredients) {
      const qty = ing.quantity * scale;
      await recordMovement(tx, companyId, {
        inventoryItemId: ing.inventoryItemId,
        type: "CONSUME",
        quantity: qty,
        notes: `Consumed for batch ${batch.code}`,
        batchId,
      });
      consumed.push({ itemId: ing.inventoryItemId, quantity: qty });
    }
    await logBatchActivity(tx, actor, batch, "Recorded ingredient use");
    await tx.batchEvent.create({
      data: {
        companyId,
        batchId,
        type: "INGREDIENT_CONSUMED",
        notes: `Consumed ${ingredients.length} ingredient(s) at ${scale.toFixed(
          2
        )}× recipe scale`,
        metadata: { scale, consumed } as Prisma.InputJsonValue,
      },
    });
  }, { isolationLevel: "Serializable" });
}

export async function getBatchIngredientState(companyId: string, batch: {
  id: string;
  recipeId: string | null;
  status: string;
  emptiedAt: Date | null;
}) {
  const [recorded, recipe] = await Promise.all([
    prisma.batchEvent.findFirst({
      where: { companyId, batchId: batch.id, type: "INGREDIENT_CONSUMED" },
      select: { id: true },
    }),
    batch.recipeId && !batch.emptiedAt && batch.status !== "COMPLETE" && batch.status !== "DUMPED"
      ? prisma.recipe.findFirst({
        where: { companyId, id: batch.recipeId, ingredients: { some: {} } },
        select: { id: true },
      })
      : null,
  ]);
  return recorded ? "recorded" : recipe ? "pending" : null;
}
