"use server";

import { logUserActivity } from "@/lib/user-activity";
import { humanize } from "@/lib/utils";
import { Prisma } from "@prisma/client";
import { receiptSchema, stockDetailsSchema } from "@/lib/inventory-details";
import { revalidatePath } from "next/cache";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  inventoryItemSchema,
  inventoryItemUpdateSchema,
  stockMovementSchema,
} from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import { recordMovement } from "@/lib/inventory";

function revalidateInventory() {
  revalidatePath("/inventory");
  revalidatePath("/inventory/[id]", "page");
  revalidatePath("/stock-movements");
  revalidatePath("/");
}

export async function createInventoryItem(
  input: unknown
): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = inventoryItemSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { openingQuantity, ...rest } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: { ...rest, companyId, currentQuantity: 0 },
      });
      if (openingQuantity > 0) {
        await recordMovement(tx, companyId, {
          inventoryItemId: item.id,
          type: "ADJUSTMENT",
          quantity: openingQuantity,
          notes: "Opening balance",
        });
      }
    });
    revalidateInventory();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function updateInventoryItem(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = inventoryItemUpdateSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await prisma.inventoryItem.update({ where: { companyId, id }, data: parsed.data });
    revalidateInventory();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function deleteInventoryItem(id: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.inventoryItem.delete({ where: { companyId, id } });
    revalidateInventory();
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        toErrorMessage(e) +
        " (items used in recipes cannot be deleted — remove them from recipes first)",
    };
  }
}

/** Manual stock movement — purchase, adjustment, return, etc. */
export async function createStockMovement(
  input: unknown
): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  const parsed = stockMovementSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await prisma.$transaction(async (tx) => {
      const movement = await recordMovement(tx, companyId, {
        inventoryItemId: parsed.data.inventoryItemId,
        type: parsed.data.type,
        quantity: parsed.data.quantity,
        notes: parsed.data.notes,
      });
      const item = await tx.inventoryItem.findUniqueOrThrow({
        where: { companyId, id: movement.inventoryItemId },
        select: { name: true, unitOfMeasure: true },
      });
      await logUserActivity(tx, actor, `Recorded ${humanize(parsed.data.type).toLowerCase()}`, `${item.name} · ${movement.quantity} ${item.unitOfMeasure}`);
    });
    revalidateInventory();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function addInventoryStock(input: unknown): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  const parsed = receiptSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid receipt." };
  const { id, inventoryItemId, quantity, notes, unitCost, ...receipt } = parsed.data;

  try {
    await prisma.$transaction(async (tx) => {
      const movement = await recordMovement(tx, companyId, {
        id,
        inventoryItemId,
        type: "PURCHASE",
        quantity,
        notes: notes || "Stock received",
        receipt: { ...receipt, ...(unitCost === undefined ? {} : { unitCost }) },
      });
      const item = await tx.inventoryItem.findUniqueOrThrow({
        where: { companyId, id: movement.inventoryItemId },
        select: { name: true, unitOfMeasure: true },
      });
      await logUserActivity(tx, actor, "Received stock", `${item.name} · ${movement.quantity} ${item.unitOfMeasure}`);
    });
    revalidateInventory();
    return { ok: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const saved = await prisma.stockMovement.findFirst({ where: { id, companyId, inventoryItemId, type: "PURCHASE" } });
      if (saved) return { ok: true };
    }
    return { ok: false, error: toErrorMessage(error) };
  }
}

export async function saveInventoryDetails(id: string, input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = stockDetailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the supplier, pack size and substitution quantities." };
  const { supplierOffers, substitutions } = parsed.data;
  const substituteIds = [...new Set(substitutions.map((option) => option.itemId))];
  if (substituteIds.includes(id) || substituteIds.length !== substitutions.length) {
    return { ok: false, error: "Choose a different ingredient for each substitution." };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const count = await tx.inventoryItem.count({
        where: { id: { in: substituteIds }, companyId, type: "RAW" },
      });
      if (count !== substituteIds.length) throw new Error("A substitute ingredient is unavailable.");
      await tx.inventoryItem.update({
        where: { id, companyId },
        data: { stockDetails: {
          supplierOffers: supplierOffers.map(({ packPrice, ...offer }) => ({
            ...offer, ...(packPrice === undefined ? {} : { packPrice }),
          })),
          substitutions,
        } },
      });
    });
    revalidateInventory();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}
