"use server";

import { isReadyToPackage } from "@/lib/batch-status";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, ADVANCEABLE_BATCH_STAGES, BatchStageConflict, advanceBatchStage, createPlannedBatch, validateBatchReferences, setBatchStatus, checkTankReady, checkTankVacancy } from "@/lib/batches";
import {
  batchSchema,
  newBatchSchema,
  batchStatusUpdateSchema,
  batchYieldSchema,
  batchPackageSchema,
  batchNoteSchema,
} from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import { recordBatchIngredients } from "@/lib/batch-ingredients";
import { recordMovement } from "@/lib/inventory";
import { calcDuty, isDraughtPackage, SPR_DISCOUNT_PCT } from "@/lib/duty";

import { hasActiveTank } from "@/lib/batch-timing";
import { batchVolumeFromRemaining, getPackagingProgress, remainingBeer } from "@/lib/production";

function revalidateBatches(id?: string) {
  revalidatePath("/batches");
  revalidatePath("/batches/history");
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
          brewDate: brewDate === undefined ? undefined
            : brewDate ? new Date(brewDate)
            : batch.status === "PLANNED" ? null : batch.brewDate,
          plannedPackageDate: plannedPackageDate === undefined ? undefined : plannedPackageDate ? new Date(plannedPackageDate) : null,
        },
      });
      if (vessel !== existingVessel && hasActiveTank({ ...batch, vessel })) {
        await tx.batchEvent.create({
          data: {
            companyId, batchId: id, type: "NOTE_ADDED",
            notes: `Assigned to ${vessel}`,
            metadata: { action: "tank_assignment", to: vessel },
          },
        });
      }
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

export async function advanceBatch(batchId: string, from: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const stage = z.enum(ADVANCEABLE_BATCH_STAGES).safeParse(from);
  if (!stage.success) return { ok: false, error: "Choose a valid batch stage." };
  try {
    await advanceBatchStage(companyId, batchId, stage.data);
    revalidateBatches(batchId);
    return { ok: true };
  } catch (error) {
    if (error instanceof BatchStageConflict ||
        (error && typeof error === "object" && "code" in error && error.code === "P2034")) {
      return { ok: false, error: "The batch stage may have changed. Review its current stage before trying again." };
    }
    return { ok: false, error: toErrorMessage(error) };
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
    await recordBatchIngredients(companyId, batchId);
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
    await setBatchStatus(companyId, batchId, status, notes);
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
  const data = parsed.data;
  const { batchId } = data;
  try {
    await prisma.$transaction(async (tx) => {
      let actualVolume: number;
      let measuredRemainingL: number | undefined;
      if ("measuredRemainingL" in data) {
        const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
        if (batch.emptiedAt || !["BREWED", "FERMENTING", "CONDITIONING", "READY_TO_PACKAGE", "PACKAGED"].includes(batch.status)) {
          throw new Error("Only an active batch can have its measured volume recorded.");
        }
        const progress = await getPackagingProgress(tx, companyId, batchId);
        if (batch.vessel !== data.basis.vessel ||
            Math.abs(progress.packagedL - data.basis.packagedL) > 0.000001 ||
            Math.abs(progress.lossL - data.basis.lossL) > 0.000001) {
          throw new Error("The tank or recorded volumes changed. Close this form and refresh the batch before saving.");
        }
        measuredRemainingL = data.measuredRemainingL;
        const total = batchVolumeFromRemaining(measuredRemainingL, progress);
        if (total === null) throw new Error("A previous packaging run is missing its pack volume. Hopper cannot reconcile the reading.");
        if (!Number.isFinite(total)) throw new Error("Enter a valid measured volume.");
        actualVolume = total;
      } else {
        actualVolume = data.actualVolume;
      }

      await tx.batch.update({ where: { companyId, id: batchId }, data: { actualVolume } });
      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: "NOTE_ADDED",
          notes: measuredRemainingL === undefined
            ? `Recorded actual yield: ${actualVolume} L`
            : `Measured ${measuredRemainingL} L available to package`,
          metadata: { actualVolume, ...(measuredRemainingL === undefined ? {} : { measuredRemainingL }) },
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
 * Package a batch into finished goods. Produces finished-goods stock (PRODUCE)
 * for the chosen product and optionally consumes packaging materials (PACKAGE).
 * Keeps the batch open between packaging runs.
 */
export async function packageBatch(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchPackageSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { batchId, productId, units, packagingItemId, packagingPerUnit, notes, finalRun, finishPlanAt } =
    parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      if (batch.emptiedAt || batch.status === "COMPLETE" || batch.status === "DUMPED") {
        throw new Error("This batch is closed.");
      }
      if (!isReadyToPackage(batch.status)) throw new Error("Mark the batch ready to package before recording a run.");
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

      let revisedPlan: Prisma.JsonObject | undefined;
      let revisedUnits: number | undefined;
      if (finishPlanAt !== undefined) {
        const targets = batch.packagingTargets;
        if (!targets || typeof targets !== "object" || Array.isArray(targets) || targets[productId] !== finishPlanAt) {
          throw new Error("This packaging plan changed. Refresh the batch before finishing the plan.");
        }
        revisedUnits = (progress.unitsByProduct[productId] ?? 0) + units;
        revisedPlan = { ...targets, [productId]: revisedUnits };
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
          status: finalRun && !batch.vessel?.trim() ? "COMPLETE" : "READY_TO_PACKAGE",
          packageDate: new Date(),
          packagingTargets: revisedPlan as Prisma.InputJsonObject | undefined,
          productId: product.id,
        },
      });

      await tx.batchEvent.create({
        data: {
          companyId,
          batchId,
          type: "PACKAGED",
          notes: notes ?? `Packaged ${units} ${units === 1 ? "unit" : "units"} of ${product.name}${revisedUnits === undefined ? "" : ` · plan revised from ${finishPlanAt} to ${revisedUnits}`}`,
          metadata: {
            productId, units, packagingItemId, packagingPerUnit, unitVolumeL,
            ...(revisedUnits === undefined ? {} : { planBefore: finishPlanAt, planAfter: revisedUnits }),
          } as Prisma.InputJsonValue,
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

async function markCleaningDue(tx: Prisma.TransactionClient, companyId: string, vessel: string | null, batchId: string) {
  if (!vessel?.trim()) return null;
  const code = vessel.trim().toUpperCase();
  await checkTankVacancy(tx, companyId, code, batchId);
  const { count } = await tx.tank.updateMany({
    where: { companyId, code },
    data: { cleaningDueAt: new Date(), causticCompletedAt: null, paaCompletedAt: null },
  });
  return count > 0 ? code : null;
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
          status: batch.status === "PACKAGED" ? "READY_TO_PACKAGE" : batch.status,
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

export async function completeBatch(batchId: string, input: unknown): Promise<ActionResult<{ cleaningTank: string | null }>> {
  const { companyId, id: userId } = await requireWebUser();
  const parsed = z.object({
    vessel: z.string().trim().min(1).nullable(),
    remainingL: litres.optional(),
    reason: z.string().trim().max(1000).optional(),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the remaining litres and reason." };
  const { vessel, remainingL, reason } = parsed.data;
  if (vessel && (remainingL === undefined || (remainingL > 0 && !reason))) {
    return { ok: false, error: "Enter the litres left before emptying and explain any beer remaining." };
  }

  try {
    const cleaningTank = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
      const currentVessel = batch.vessel?.trim() || null;
      if (batch.emptiedAt || (batch.status === "COMPLETE" && !currentVessel)) return null;
      if (currentVessel !== vessel) throw new Error("The assigned tank changed. Refresh the batch before completing it.");
      if (!isReadyToPackage(batch.status) && !(vessel && (batch.status === "DUMPED" || batch.status === "COMPLETE"))) {
        throw new Error("Mark the batch ready to package before completing it.");
      }

      const tankToClean = await markCleaningDue(tx, companyId, vessel, batchId);
      const status = batch.status === "DUMPED" ? "DUMPED" : "COMPLETE";
      await tx.batch.update({
        where: { companyId, id: batchId },
        data: { status, ...(vessel ? { vessel: null, emptiedAt: new Date() } : {}) },
      });
      await tx.batchEvent.create({
        data: {
          companyId, batchId,
          type: vessel ? "NOTE_ADDED" : "STATUS_CHANGED",
          notes: vessel
            ? `${status === "COMPLETE" ? "Batch completed. " : ""}Emptied ${vessel} · ${remainingL} L left before emptying${reason ? ` · ${reason}` : ""}${tankToClean ? " · Needs cleaning" : ""}`
            : "Batch completed",
          metadata: vessel
            ? { action: "empty", vessel, remainingL: remainingL ?? 0, reason: reason || null, userId }
            : { from: batch.status, to: status, userId },
        },
      });
      return tankToClean;
    }, { isolationLevel: "Serializable" });
    revalidateBatches(batchId);
    return { ok: true, data: { cleaningTank } };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}
