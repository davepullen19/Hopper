"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, createPlannedBatch, validateBatchReferences } from "@/lib/batches";
import {
  batchSchema,
  newBatchSchema,
  batchStatusUpdateSchema,
  batchYieldSchema,
  batchPackageSchema,
  batchNoteSchema,
} from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import { recordMovement } from "@/lib/inventory";
import { calcDuty, isDraughtPackage, SPR_DISCOUNT_PCT } from "@/lib/duty";

import { getPackagingProgress, remainingBeer } from "@/lib/production";

function revalidateBatches(id?: string) {
  revalidatePath("/batches");
  if (id) revalidatePath(`/batches/${id}`, "layout");
  revalidatePath("/inventory");
  revalidatePath("/stock-movements");
  revalidatePath("/settings/brewery");
  revalidatePath("/");
}

// ---------- CRUD ----------

export async function createBatch(input: unknown): Promise<ActionResult<string>> {
  const { companyId } = await requireWebUser();
  const parsed = newBatchSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const batch = await createPlannedBatch(companyId, parsed.data);
    revalidateBatches(batch.id);
    return { ok: true, data: batch.id };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "Batch code must be unique") };
  }
}

export async function updateBatch(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { recipeId, productId, brewDate, plannedPackageDate, ...rest } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id } });
      const vessel = rest.vessel?.trim().toUpperCase() || null;
      const existingVessel = batch.vessel?.trim().toUpperCase() || null;
      if ((batch.emptiedAt || (batch.status !== "PLANNED" && existingVessel)) && vessel !== existingVessel) {
        throw new Error("Use the batch's transfer or empty tank action to change its vessel.");
      }
      if (vessel && vessel !== existingVessel && batch.status !== "PLANNED") {
        await checkTankReady(tx, companyId, vessel, id);
      }
      await validateBatchReferences(tx, companyId, recipeId, productId);
      await tx.batch.update({
        where: { companyId, id },
        data: {
          ...rest,
          vessel,
          recipeId: recipeId || null,
          productId: productId || null,
          brewDate: brewDate ? new Date(brewDate) : null,
          plannedPackageDate: plannedPackageDate === undefined ? undefined : plannedPackageDate ? new Date(plannedPackageDate) : null,
        },
      });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "Batch code must be unique") };
  }
}

export async function deleteBatch(id: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.$transaction(async (tx) => {
      const trackedEvent = await tx.containerEvent.findFirst({
        where: { lot: { companyId, batchId: id } },
        select: { id: true },
      });
      if (trackedEvent) throw new Error("This batch has tracked container history and cannot be deleted.");
      await tx.batch.delete({ where: { companyId, id } });
    }, { isolationLevel: "Serializable" });
    revalidateBatches();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

// ---------- Batch actions (each writes a BatchEvent) ----------

/** Move PLANNED -> BREWED, stamp brew date. */
export async function startBatch(batchId: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.status !== "PLANNED" || batch.emptiedAt) throw new Error("Only planned batches can be started.");
      if (batch.vessel) await checkTankReady(tx, companyId, batch.vessel, batchId);
      await tx.batch.update({
        where: { companyId, id: batchId },
        data: {
          status: "BREWED",
          brewDate: batch.brewDate ?? new Date(),
        },
      });
      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: "BREWED",
          notes: "Batch started / brewed",
          metadata: { from: batch.status, to: "BREWED" } as Prisma.InputJsonValue,
        },
      });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

/**
 * Consume the linked recipe's ingredients from raw/packaging inventory,
 * scaled by plannedVolume / recipe.targetBatchVolume. Creates one CONSUME
 * stock movement per ingredient plus a single INGREDIENT_CONSUMED batch event.
 */
export async function consumeIngredients(batchId: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({
        where: { companyId, id: batchId },
        include: { recipe: { include: { ingredients: true } } },
      });
      if (!batch.recipe)
        throw new Error("Batch has no linked recipe to consume from.");
      const ingredients = batch.recipe.ingredients;
      if (ingredients.length === 0)
        throw new Error("Recipe has no ingredients.");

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
    });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function changeBatchStatus(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchStatusUpdateSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { batchId, status, notes } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt && status !== "COMPLETE" && status !== "DUMPED") throw new Error("This tank has already been emptied.");
      if (batch.vessel && status !== batch.status) {
        if (ACTIVE_BATCH_STATUSES.includes(status) && status !== "PLANNED") {
          await checkTankReady(tx, companyId, batch.vessel, batchId);
        } else if (batch.status !== "PLANNED") {
          const tank = await tx.tank.findUnique({
            where: { companyId_code: { companyId, code: batch.vessel.trim().toUpperCase() } },
          });
          if (tank) throw new Error("Use Empty tank to close this batch and start the cleaning checklist.");
        }
      }
      await tx.batch.update({ where: { companyId, id: batchId }, data: { status } });
      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: status === "DUMPED" ? "DUMPED" : "STATUS_CHANGED",
          notes: notes ?? `Status: ${batch.status} → ${status}`,
          metadata: { from: batch.status, to: status } as Prisma.InputJsonValue,
        },
      });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function recordYield(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchYieldSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { batchId, actualVolume } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.batch.update({
        where: { companyId, id: batchId },
        data: { actualVolume },
      });
      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: "NOTE_ADDED",
          notes: `Recorded actual yield: ${actualVolume} L`,
          metadata: { actualVolume } as Prisma.InputJsonValue,
        },
      });
    });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

/**
 * Package a batch into finished goods. Produces finished-goods stock (PRODUCE)
 * for the chosen product and optionally consumes packaging materials (PACKAGE).
 * Keeps the batch open between packaging runs.
 */
export async function packageBatch(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchPackageSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { batchId, productId, units, packagingItemId, packagingPerUnit, notes, finalRun } =
    parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt || batch.status === "COMPLETE" || batch.status === "DUMPED") {
        throw new Error("This batch is closed.");
      }
      if (batch.vessel) await checkTankReady(tx, companyId, batch.vessel, batchId);
      const product = await tx.product.findUniqueOrThrow({
        where: { companyId, id: productId },
        include: { inventoryItem: true },
      });

      const progress = await getPackagingProgress(tx, companyId, batchId);
      const remaining = remainingBeer(batch.actualVolume, progress);
      const unitVolumeL = product.taxableVolumeL;
      if (remaining !== null && unitVolumeL && units * unitVolumeL > remaining + 0.001) {
        throw new Error("This run exceeds the recorded beer remaining. Check the quantity and the batch's actual yield.");
      }

      // Ensure a finished-goods inventory record exists for the product.
      let fgItemId = product.inventoryItem?.id;
      if (!fgItemId) {
        const created = await tx.inventoryItem.create({
          data: {
            companyId,
            name: `${product.name} (${product.unitSize})`,
            type: "FINISHED_GOODS",
            category: product.style,
            unitOfMeasure: "units",
            currentQuantity: 0,
            reorderThreshold: 0,
            productId: product.id,
          },
        });
        fgItemId = created.id;
      }

      await recordMovement(tx, companyId, {
        inventoryItemId: fgItemId,
        type: "PRODUCE",
        quantity: units,
        notes: `Packaged from batch`,
        batchId,
      });

      if (packagingItemId) {
        await recordMovement(tx, companyId, {
          inventoryItemId: packagingItemId,
          type: "PACKAGE",
          quantity: units * (packagingPerUnit || 1),
          notes: `Packaging used for batch`,
          batchId,
        });
      }

      await tx.batch.update({
        where: { companyId, id: batchId },
        data: {
          status: finalRun && !batch.vessel?.trim() ? "COMPLETE" :
            batch.status === "PACKAGED" || batch.status === "PLANNED" ? "CONDITIONING" : batch.status,
          packageDate: new Date(),
          productId: product.id,
        },
      });

      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: "PACKAGED",
          notes: notes ?? `Packaged ${units} ${units === 1 ? "unit" : "units"} of ${product.name}`,
          metadata: { productId, units, packagingItemId, packagingPerUnit, unitVolumeL } as Prisma.InputJsonValue,
        },
      });

      // Duty point: record the alcohol duty owed for this packaging run.
      // Only possible if the product carries an ABV and a taxable volume.
      if (product.abv != null && product.taxableVolumeL != null) {
        const draught = isDraughtPackage(product.packageType);
        const d = calcDuty({
          abv: product.abv,
          volumePerUnitL: product.taxableVolumeL,
          units,
          draught,
          sprDiscountPct: SPR_DISCOUNT_PCT,
        });
        await tx.dutyRecord.create({
          data: {
            companyId,
            productId: product.id,
            batchId,
            units,
            abv: product.abv,
            volumePerUnitL: product.taxableVolumeL,
            lpaTotal: d.lpaTotal,
            draught,
            baseRate: d.baseRate,
            sprDiscountPct: SPR_DISCOUNT_PCT,
            effectiveRate: d.effectiveRate,
            dutyAmount: d.dutyAmount,
          },
        });
      }
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    revalidatePath("/duty");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function addBatchNote(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchNoteSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { batchId, notes } = parsed.data;
  try {
    await prisma.batch.findUniqueOrThrow({ where: { id: batchId, companyId } });
    await prisma.batchEvent.create({
      data: { companyId, batchId, type: "NOTE_ADDED", notes },
    });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

async function checkTankReady(tx: Prisma.TransactionClient, companyId: string, vessel: string, batchId: string) {
  const code = vessel.trim().toUpperCase();
  const tank = await tx.tank.findUnique({ where: { companyId_code: { companyId, code } } });
  if (!tank) return null;
  if (!tank.inService) throw new Error("This tank is out of service.");
  if (tank.cleaningDueAt && (!tank.causticCompletedAt || !tank.paaCompletedAt)) {
    throw new Error("Complete both cleaning steps before using this tank.");
  }
  await checkTankVacancy(tx, companyId, code, batchId);
  return tank;
}

async function checkTankVacancy(tx: Prisma.TransactionClient, companyId: string, code: string, batchId: string) {
  const occupant = await tx.batch.findFirst({
    where: {
      companyId,
      id: { not: batchId },
      status: { in: ACTIVE_BATCH_STATUSES.filter((status) => status !== "PLANNED") },
      vessel: { equals: code, mode: "insensitive" },
    },
    select: { code: true },
  });
  if (occupant) throw new Error(`This tank is occupied by batch ${occupant.code}.`);
}

async function markCleaningDue(tx: Prisma.TransactionClient, companyId: string, vessel: string | null, batchId: string) {
  if (!vessel?.trim()) return;
  const code = vessel.trim().toUpperCase();
  await checkTankVacancy(tx, companyId, code, batchId);
  await tx.tank.updateMany({
    where: { companyId, code },
    data: { cleaningDueAt: new Date(), causticCompletedAt: null, paaCompletedAt: null },
  });
}

export async function savePackagingTarget(batchId: string, productId: string, units: number): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  if (!Number.isSafeInteger(units) || units < 0) return { ok: false, error: "Enter a whole number of units." };
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt || batch.status === "COMPLETE" || batch.status === "DUMPED") throw new Error("This batch is closed.");
      await validateBatchReferences(tx, companyId, null, productId);
      if (!productId) throw new Error("Choose a product.");
      const current = batch.packagingTargets;
      const targets = current && typeof current === "object" && !Array.isArray(current) ? { ...current } : {};
      if (units === 0) delete targets[productId];
      else targets[productId] = units;
      await tx.batch.update({ where: { companyId, id: batchId }, data: { packagingTargets: targets } });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

const litres = z.number().finite().nonnegative();

export async function recordVesselChange(batchId: string, input: unknown): Promise<ActionResult> {
  const { companyId, id: userId } = await requireWebUser();
  const parsed = z.object({
    vessel: z.string().trim().min(1).max(60).transform((value) => value.toUpperCase()),
    movedL: litres.positive(),
    lossL: litres,
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Select a destination and enter valid transfer volumes." };
  const { vessel, movedL, lossL } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt || batch.status === "PLANNED" || batch.status === "COMPLETE" || batch.status === "DUMPED") {
        throw new Error("Start the batch before recording a transfer.");
      }
      if (batch.vessel?.trim().toUpperCase() === vessel) throw new Error("Choose a different tank.");
      const tank = await checkTankReady(tx, companyId, vessel, batchId);
      if (!tank) throw new Error("Choose a registered tank.");
      if (movedL > tank.capacityL) throw new Error("The transfer exceeds the destination tank capacity.");
      const progress = await getPackagingProgress(tx, companyId, batchId);
      await markCleaningDue(tx, companyId, batch.vessel, batchId);
      await tx.batch.update({
        where: { companyId, id: batchId },
        data: {
          vessel,
          actualVolume: progress.volumeKnown ? movedL + lossL + progress.packagedL + progress.lossL : batch.actualVolume,
          status: batch.status === "PACKAGED" ? "CONDITIONING" : batch.status,
        },
      });
      await tx.batchEvent.create({
        data: {
          companyId, batchId, type: "NOTE_ADDED",
          notes: `Transferred ${movedL} L from ${batch.vessel || "brewhouse"} to ${vessel}${lossL ? ` · ${lossL} L lost` : ""}`,
          metadata: { action: "transfer", from: batch.vessel, to: vessel, movedL, lossL, userId },
        },
      });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function emptyBatchTank(batchId: string, input: unknown): Promise<ActionResult> {
  const { companyId, id: userId } = await requireWebUser();
  const parsed = z.object({ remainingL: litres, reason: z.string().trim().min(1).max(1000) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter remaining litres and a reason." };
  const { remainingL, reason } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt) return;
      if (!batch.vessel?.trim() || batch.status === "PLANNED") throw new Error("This batch has no active tank.");
      await markCleaningDue(tx, companyId, batch.vessel, batchId);
      await tx.batch.update({
        where: { companyId, id: batchId },
        data: { vessel: null, emptiedAt: new Date(), status: batch.status === "DUMPED" ? "DUMPED" : "COMPLETE" },
      });
      await tx.batchEvent.create({
        data: {
          companyId, batchId, type: "NOTE_ADDED",
          notes: `Emptied ${batch.vessel} · ${remainingL} L remaining · ${reason}`,
          metadata: { action: "empty", vessel: batch.vessel, remainingL, reason, userId },
        },
      });
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}
