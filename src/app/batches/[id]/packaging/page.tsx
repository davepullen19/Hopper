import { TankCleaningHandoff } from "../tank-cleaning-handoff";
import { isReadyToPackage } from "@/lib/batch-status";
import { MarkReadyButton } from "../mark-ready-button";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { printablePackagingLotWhere } from "@/lib/traceability";
import { BatchYield } from "../batch-yield";
import { CompleteBatchButton } from "../complete-batch-button";
import { ProductionControls } from "../production-controls";
import { PackageBatchDialog } from "../package-batch-dialog";
import { getBatch } from "../get-batch";

export default async function BatchPackagingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { batch, companyId } = await getBatch(id);
  const [products, packagingItems, tanks, packagingLots, progress] = await Promise.all([
    prisma.product.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitSize: true, taxableVolumeL: true, packageType: true, inventoryItem: { select: { id: true } } },
    }),
    prisma.inventoryItem.findMany({
      where: { companyId, type: "PACKAGING" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitOfMeasure: true },
    }),
    prisma.tank.findMany({
      where: { companyId, inService: true },
      select: { code: true, name: true, cleaningDueAt: true, paaCompletedAt: true },
      orderBy: { code: "asc" },
    }),
    prisma.stockMovement.findMany({
      where: { ...printablePackagingLotWhere, companyId, batchId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, quantity: true, createdAt: true, inventoryItem: { select: { product: { select: { id: true } } } } },
    }),
    getPackagingProgress(prisma, companyId, id),
  ]);

  const savedTargets = batch.packagingTargets;
  const targets = savedTargets && typeof savedTargets === "object" && !Array.isArray(savedTargets)
    ? Object.fromEntries(Object.entries(savedTargets).filter((entry): entry is [string, number] => typeof entry[1] === "number"))
    : {};
  const canPlan = !batch.emptiedAt && batch.status !== "COMPLETE" && batch.status !== "DUMPED";
  const destinations = tanks.filter((tank) =>
    tank.code !== batch.vessel?.trim().toUpperCase() && (!tank.cleaningDueAt || tank.paaCompletedAt)
  );

  const remainingL = remainingBeer(batch.actualVolume, progress);
  const canRecord = canPlan && isReadyToPackage(batch.status);
  const canComplete = canRecord || (!canPlan && !batch.emptiedAt && !!batch.vessel?.trim());

  return (
    <div className="space-y-4">
      {batch.emptiedAt && <TankCleaningHandoff batchId={batch.id} companyId={companyId} />}
      {canRecord && <BatchYield batchId={id} vessel={batch.vessel} actualVolume={batch.actualVolume} remainingL={remainingL} progress={{ packagedL: progress.packagedL, lossL: progress.lossL, volumeKnown: progress.volumeKnown }} />}
      {canPlan && !canRecord && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3">
          <p className="text-sm text-muted-foreground">You can plan quantities and print labels now. Record filled stock once the batch is ready.</p>
          {batch.status === "CONDITIONING" && <MarkReadyButton batchId={id} />}
        </div>
      )}
      {(canRecord || canComplete) && (
        <div className="flex flex-wrap items-center gap-2">
          {canRecord && <PackageBatchDialog
            batchId={batch.id}
            defaultProductId={batch.productId}
            products={products}
            packagingItems={packagingItems}
            remainingL={remainingL}
          />}
          {canComplete && <CompleteBatchButton batchId={id} vessel={batch.vessel} remainingL={remainingL} alreadyClosed={!canPlan} />}
        </div>
      )}
      {!canPlan && <p className="text-sm font-medium">{batch.status === "DUMPED" ? "Batch dumped" : "Batch complete"}</p>}
      <ProductionControls
        batchId={batch.id}
        remainingL={remainingL}
        packagedL={progress.volumeKnown ? progress.packagedL : null}
        products={products}
        packagingItems={packagingItems}
        tanks={destinations}
        targets={targets}
        packaged={{ ...progress.unitsByProduct }}
        labelLots={packagingLots.flatMap((lot) => lot.inventoryItem.product ? [{
          id: lot.id, productId: lot.inventoryItem.product.id, quantity: lot.quantity, date: formatDateTime(lot.createdAt),
        }] : [])}
        canPlan={canPlan}
        canRecord={canRecord}
        canTransfer={canPlan && batch.status !== "PLANNED" && destinations.length > 0}
      />
    </div>
  );
}
