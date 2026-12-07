"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { recipeSchema } from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";

function revalidateRecipes() {
  revalidatePath("/recipes");
  revalidatePath("/batches");
  revalidatePath("/batches/planned");
}

async function validateRecipeReferences(
  db: Prisma.TransactionClient, companyId: string, productId: string | null | undefined, ingredientIds: string[],
) {
  if (productId) await db.product.findUniqueOrThrow({ where: { companyId, id: productId } });
  const ids = [...new Set(ingredientIds)];
  const count = await db.inventoryItem.count({ where: { companyId, id: { in: ids } } });
  if (count !== ids.length) throw new Error("Ingredient not found.");
}

export async function createRecipe(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { ingredients, productId, ...rest } = parsed.data;
  try {
    await validateRecipeReferences(prisma, companyId, productId, ingredients.map((i) => i.inventoryItemId));
    await prisma.recipe.create({
      data: {
        ...rest,
        companyId,
        productId: productId || null,
        ingredients: {
          create: ingredients.map((i) => ({
            companyId,
            inventoryItemId: i.inventoryItemId,
            quantity: i.quantity,
            notes: i.notes ?? null,
          })),
        },
      },
    });
    revalidateRecipes();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "Duplicate ingredient in recipe") };
  }
}

export async function updateRecipe(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { ingredients, productId, ...rest } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      await validateRecipeReferences(tx, companyId, productId, ingredients.map((i) => i.inventoryItemId));
      await tx.recipe.update({
        where: { companyId, id },
        data: { ...rest, productId: productId || null },
      });
      // Replace the ingredient set wholesale — simplest correct approach.
      await tx.recipeIngredient.deleteMany({ where: { companyId, recipeId: id } });
      if (ingredients.length) {
        await tx.recipeIngredient.createMany({
          data: ingredients.map((i) => ({
            recipeId: id,
            companyId,
            inventoryItemId: i.inventoryItemId,
            quantity: i.quantity,
            notes: i.notes ?? null,
          })),
        });
      }
    });
    revalidateRecipes();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "Duplicate ingredient in recipe") };
  }
}

export async function deleteRecipe(id: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.recipe.delete({ where: { companyId, id } });
    revalidateRecipes();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}
