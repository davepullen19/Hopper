import { logBatchActivity, type ActivityActor } from "@/lib/user-activity";
import { humanize } from "@/lib/utils";
import { tankNeedsCleaning } from "@/lib/tanks";
import type { BatchStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { allocateCode } from "@/lib/brewery-codes";
import type { NewBatchInput } from "@/lib/validations";

export const ACTIVE_BATCH_STATUSES: BatchStatus[] = [
  "PLANNED",
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
  "READY_TO_PACKAGE",
  "PACKAGED",
];

export function createPlannedBatch(companyId: string, input: NewBatchInput, db?: Prisma.TransactionClient, actor?: ActivityActor): Promise<{ id: string }> {
  if (!db) return prisma.$transaction((tx) => createPlannedBatch(companyId, input, tx, actor));
  return insertPlannedBatch(companyId, input, db).then(async (batch) => {
    if (actor) await logBatchActivity(db, actor, batch, "Created batch");
    return { id: batch.id };
  });
}

async function insertPlannedBatch(companyId: string, { code, name, recipeId, productId, brewDate, plannedPackageDate, ...details }: NewBatchInput, db: Prisma.TransactionClient) {
  await validateBatchReferences(db, companyId, recipeId, productId);
  return db.batch.create({
    data: {
      ...details,
      name: name ?? "",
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
    select: { id: true, code: true },
  });
}

export function updateBatchNickname(companyId: string, batchId: string, nickname: string, actor: ActivityActor) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.update({
      where: { companyId, id: batchId },
      data: { name: nickname },
      select: { id: true, code: true },
    });
    await logBatchActivity(tx, actor, batch, "Changed batch nickname");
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

export const ADVANCEABLE_BATCH_STAGES = ["PLANNED", "BREWED", "FERMENTING", "CONDITIONING"] as const;

export function advanceBatchStage(companyId: string, batchId: string, from: typeof ADVANCEABLE_BATCH_STAGES[number], actor: ActivityActor) {
  if (from === "PLANNED") return startPlannedBatch(companyId, batchId, actor);
  const next = {
    BREWED: "FERMENTING",
    FERMENTING: "CONDITIONING",
    CONDITIONING: "READY_TO_PACKAGE",
  } as const;
  return setBatchStatus(companyId, batchId, next[from], actor, from === "CONDITIONING" ? "Marked ready to package" : undefined, from);
}

export function startPlannedBatch(companyId: string, batchId: string, actor: ActivityActor) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
    if (batch.status !== "PLANNED" || batch.emptiedAt) throw new BatchStageConflict("Only planned batches can be started.");
    if (batch.vessel) await checkTankReady(tx, companyId, batch.vessel, batchId);
    await tx.batch.update({
      where: { companyId, id: batchId },
      data: {
        status: "BREWED",
        brewDate: batch.brewDate ?? new Date(),
      },
    });
    await logBatchActivity(tx, actor, batch, "Started brewing");
    await tx.batchEvent.create({
      data: {
        companyId,
        batchId,
        type: "BREWED",
        notes: "Batch started / brewed",
        metadata: { from: batch.status, to: "BREWED", vessel: batch.vessel } as Prisma.InputJsonValue,
      },
    });
  }, { isolationLevel: "Serializable" });
}

export class BatchStageConflict extends Error {}
export class BatchStageBlocked extends Error {}

export function setBatchStatus(companyId: string, batchId: string, status: BatchStatus, actor: ActivityActor, notes?: string, expectedStatus?: BatchStatus) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.findUniqueOrThrow({ where: { companyId, id: batchId } });
    if (expectedStatus && batch.status !== expectedStatus) throw new BatchStageConflict();
    if (batch.emptiedAt && status !== "COMPLETE" && status !== "DUMPED") throw new BatchStageBlocked("This tank has already been emptied.");
    if (batch.vessel && status !== batch.status) {
      if (ACTIVE_BATCH_STATUSES.includes(status) && status !== "PLANNED") {
        await checkTankReady(tx, companyId, batch.vessel, batchId);
      } else if (batch.status !== "PLANNED") {
        const tank = await tx.tank.findUnique({
          where: { companyId_code: { companyId, code: batch.vessel.trim().toUpperCase() } },
        });
        if (tank) throw new BatchStageBlocked("Use Empty tank to close this batch and start the cleaning checklist.");
      }
    }
    const starting = status === "BREWED" && batch.status === "PLANNED";
    await tx.batch.update({
      where: { companyId, id: batchId },
      data: { status, brewDate: starting && !batch.brewDate ? new Date() : undefined },
    });
    await logBatchActivity(tx, actor, batch, `Changed batch status to ${humanize(status === "BREWED" ? "BREWING" : status)}`);
    await tx.batchEvent.create({
      data: {
        companyId,
        batchId,
        type: status === "DUMPED" ? "DUMPED" : "STATUS_CHANGED",
        notes: notes ?? `Status: ${batch.status} → ${status}`,
        metadata: {
          from: batch.status,
          to: status,
          ...(starting ? { vessel: batch.vessel } : {}),
        } as Prisma.InputJsonValue,
      },
    });
  }, { isolationLevel: "Serializable" });
}

export async function checkTankReady(tx: Prisma.TransactionClient, companyId: string, vessel: string, batchId: string) {
  const code = vessel.trim().toUpperCase();
  const tank = await tx.tank.findUnique({ where: { companyId_code: { companyId, code } } });
  if (!tank) return null;
  if (!tank.inService) throw new BatchStageBlocked("This tank is out of service.");
  if (tankNeedsCleaning(tank)) {
    throw new BatchStageBlocked("Complete both cleaning steps before using this tank.");
  }
  await checkTankVacancy(tx, companyId, code, batchId);
  return tank;
}

export async function checkTankVacancy(tx: Prisma.TransactionClient, companyId: string, code: string, batchId: string) {
  const occupant = await tx.batch.findFirst({
    where: {
      companyId,
      id: { not: batchId },
      status: { in: ACTIVE_BATCH_STATUSES.filter((status) => status !== "PLANNED") },
      vessel: { equals: code, mode: "insensitive" },
    },
    select: { code: true },
  });
  if (occupant) throw new BatchStageBlocked(`This tank is occupied by batch ${occupant.code}.`);
}
