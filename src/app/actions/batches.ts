"use server";

import { closePackagedBatch, markCleaningDue, recordPackagingRun, revalidateBatches, saveBatchYield, updatePackagingPlan } from "@/lib/batch-packaging";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, ADVANCEABLE_BATCH_STAGES, BatchStageConflict, advanceBatchStage, createPlannedBatch, updateBatchNickname, validateBatchReferences, setBatchStatus, checkTankReady } from "@/lib/batches";
import {
  batchSchema,
  newBatchSchema,
  batchStatusUpdateSchema,
  batchNoteSchema,
  batchNicknameSchema,
} from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import { recordBatchIngredients } from "@/lib/batch-ingredients";

import { hasActiveTank } from "@/lib/batch-timing";
import { getPackagingProgress } from "@/lib/production";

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
  return saveBatchYield(companyId, input);
}

export async function packageBatch(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  return recordPackagingRun(companyId, input);
}

export async function renameBatch(batchId: string, nickname: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = batchNicknameSchema.safeParse(nickname);
  if (!parsed.success) return { ok: false, error: "Enter a valid nickname." };

  try {
    await updateBatchNickname(companyId, batchId, parsed.data);
    revalidatePath("/batches");
  revalidatePath("/batches/planned");
    revalidatePath("/batches/history");
    revalidatePath(`/batches/${batchId}`, "layout");
    revalidatePath("/settings/brewery");
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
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

export async function savePackagingTarget(batchId: string, productId: string, units: number): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  return updatePackagingPlan(companyId, batchId, productId, units);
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
  const { companyId, id } = await requireWebUser();
  return closePackagedBatch(companyId, id, batchId, input);
}
