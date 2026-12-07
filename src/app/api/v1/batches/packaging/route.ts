import { z } from "zod";
import { closePackagedBatch, recordPackagingRun, saveBatchYield, updatePackagingPlan } from "@/lib/batch-packaging";
import { isReadyToPackage } from "@/lib/batch-status";
import { prisma } from "@/lib/db";
import { mobileError, mobileJson, mobileRoute } from "@/lib/mobile-api";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { printablePackagingLotWhere } from "@/lib/traceability";

const editors = ["OWNER", "ADMIN", "BREWER"] as const;

export const GET = mobileRoute(async (request, user) => {
  const id = new URL(request.url).searchParams.get("batchId");
  if (!id) return mobileError(400, "invalid_input", "Choose a batch.");
  const { companyId } = user;
  const batch = await prisma.batch.findUnique({
    where: { id, companyId },
    select: { status: true, emptiedAt: true, vessel: true, actualVolume: true, plannedVolume: true, packagingTargets: true },
  });
  if (!batch) return mobileError(404, "batch_missing", "Batch not found.");

  const canEdit = editors.some((role) => role === user.role);
  const closed = batch.status === "COMPLETE" || batch.status === "DUMPED";
  const canPlan = canEdit && !closed && !batch.emptiedAt;
  const canRecord = canPlan && isReadyToPackage(batch.status);
  const targets = batch.packagingTargets;
  const plan = targets && typeof targets === "object" && !Array.isArray(targets) ? targets : {};
  const [progress, lots, materials] = await Promise.all([
    getPackagingProgress(prisma, companyId, id),
    prisma.stockMovement.findMany({
      where: { ...printablePackagingLotWhere, companyId, batchId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, quantity: true, inventoryItem: { select: { productId: true } } },
    }),
    canRecord ? prisma.inventoryItem.findMany({
      where: { companyId, type: "PACKAGING" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }) : [],
  ]);
  const products = await prisma.product.findMany({
    where: { companyId, ...(canPlan ? {} : { id: { in: [...Object.keys(plan), ...Object.keys(progress.unitsByProduct), ...lots.flatMap((lot) => lot.inventoryItem.productId ?? [])] } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, unitSize: true, taxableVolumeL: true, packageType: true },
  });

  return mobileJson({
    status: batch.status,
    vessel: batch.vessel,
    actualVolume: batch.actualVolume,
    canPlan,
    canRecord,
    canClose: canRecord || (canEdit && closed && !batch.emptiedAt && !!batch.vessel?.trim()),
    remainingL: remainingBeer(batch.actualVolume, progress),
    availableForPlanL: remainingBeer(batch.actualVolume ?? batch.plannedVolume, progress),
    packagedL: progress.volumeKnown ? progress.packagedL : null,
    lossL: progress.lossL,
    products: products.map((product) => {
      const target = plan[product.id];
      const runs = lots.filter((lot) => lot.inventoryItem.productId === product.id);
      return {
        ...product,
        planned: typeof target === "number" ? target : 0,
        filled: progress.unitsByProduct[product.id] ?? runs.reduce((sum, run) => sum + run.quantity, 0),
        runs: runs.map(({ id, quantity }) => ({ id, quantity })),
      };
    }),
    materials,
  });
});

const batchId = z.string().trim().min(1);
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan"), batchId, productId: z.string().min(1), units: z.number().int().nonnegative() }),
  z.object({ action: z.literal("record"), batchId, productId: z.string().min(1), units: z.number().int().positive(), finishPlanAt: z.number().int().positive().optional(), packagingItemId: z.string().min(1).optional(), packagingPerUnit: z.number().positive().optional() }),
  z.object({ action: z.literal("yield"), batchId, measuredRemainingL: z.number().nonnegative(), basis: z.object({ vessel: z.string().nullable(), packagedL: z.number().nonnegative(), lossL: z.number().nonnegative() }) }),
  z.object({ action: z.literal("close"), batchId, vessel: z.string().nullable(), remainingL: z.number().nonnegative().optional(), reason: z.string().max(1000).optional() }),
]);

export const POST = mobileRoute(async (request, user) => {
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileError(400, "invalid_input", "Check the packaging quantities and try again.");
  const data = parsed.data;
  const { companyId } = user;
  if (data.action === "record" && data.packagingItemId) {
    const material = await prisma.inventoryItem.findFirst({
      where: { id: data.packagingItemId, companyId, type: "PACKAGING" },
      select: { id: true },
    });
    if (!material) return mobileError(400, "invalid_material", "Choose a packaging material.");
  }
  const result = await (data.action === "plan" ? updatePackagingPlan(companyId, data.batchId, data.productId, data.units, user)
    : data.action === "record" ? recordPackagingRun(companyId, data, user)
    : data.action === "yield" ? saveBatchYield(companyId, data, user)
    : closePackagedBatch(companyId, user, data.batchId, data));
  return result.ok ? mobileJson({ ok: true }) : mobileError(409, "packaging_blocked", result.error ?? "Could not update packaging.");
}, editors);
