import { TankCleaningHandoff } from "../tank-cleaning-handoff";
import { isReadyToPackage } from "@/lib/batch-status";
import { MarkReadyButton } from "../mark-ready-button";
import { prisma } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { printablePackagingLotWhere } from "@/lib/traceability";
import { BatchYield } from "../batch-yield";
import { CompleteBatchButton } from "../complete-batch-button";
import { ProductionControls } from "../production-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBatch } from "../get-batch";

export default async function BatchPackagingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { batch, companyId } = await getBatch(id);
  const canPlan = !batch.emptiedAt && batch.status !== "COMPLETE" && batch.status !== "DUMPED";
  const canRecord = canPlan && isReadyToPackage(batch.status);
  const canTransfer = canPlan && batch.status !== "PLANNED";
  const [products, packagingItems, tanks, packagingLots, progress] = await Promise.all([
    prisma.product.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitSize: true, taxableVolumeL: true, packageType: true, inventoryItem: { select: { id: true } } },
    }),
    canRecord ? prisma.inventoryItem.findMany({
      where: { companyId, type: "PACKAGING" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitOfMeasure: true },
    }) : [],
    canTransfer ? prisma.tank.findMany({
      where: { companyId, inService: true },
      select: { code: true, name: true, cleaningDueAt: true, paaCompletedAt: true },
      orderBy: { code: "asc" },
    }) : [],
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
  const destinations = tanks.filter((tank) =>
    tank.code !== batch.vessel?.trim().toUpperCase() && (!tank.cleaningDueAt || tank.paaCompletedAt)
  );

  const remainingL = remainingBeer(batch.actualVolume, progress);
  const canComplete = canRecord || (!canPlan && !batch.emptiedAt && !!batch.vessel?.trim());

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{canRecord ? "Ready to package" : canPlan ? "Plan packaging" : batch.status === "DUMPED" ? "Batch dumped" : "Batch complete"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canPlan && !canRecord ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Plan quantities and print labels ahead of time. Record filled units once the batch is ready to package.</p>
              {batch.status === "CONDITIONING" && <MarkReadyButton batchId={id} />}
            </div>
          ) : (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {canRecord && <div>
                <dt className="text-xs text-muted-foreground">Left to package</dt>
                <dd className="text-lg font-semibold tabular-nums">{remainingL === null ? "—" : `${formatNumber(remainingL, 3)} L`}</dd>
              </div>}
              <div>
                <dt className="text-xs text-muted-foreground">Packaged</dt>
                <dd className="text-lg font-semibold tabular-nums">{progress.volumeKnown ? `${formatNumber(progress.packagedL, 3)} L` : "—"}</dd>
              </div>
              {progress.lossL > 0 && <div>
                <dt className="text-xs text-muted-foreground">Recorded losses</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatNumber(progress.lossL, 3)} L</dd>
              </div>}
            </dl>
          )}
          {canRecord && <BatchYield batchId={id} vessel={batch.vessel} actualVolume={batch.actualVolume} remainingL={remainingL} progress={{
            packagedL: progress.packagedL,
            lossL: progress.lossL,
            volumeKnown: progress.volumeKnown,
          }} />}
          {!canRecord && !canPlan && !progress.volumeKnown && <p className="text-sm text-muted-foreground">A recorded run is missing its pack volume.</p>}
        </CardContent>
      </Card>
      <ProductionControls
        batchId={batch.id}
        remainingL={remainingL}
        defaultProductId={batch.productId}
        planVolumeL={remainingBeer(batch.actualVolume ?? batch.plannedVolume, progress)}
        usesPlannedVolume={batch.actualVolume === null}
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
        canTransfer={canTransfer && destinations.length > 0}
      />
      {canComplete && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold">{canPlan ? "Close out packaging" : "Tank handoff"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {canPlan ? "Complete the batch after recording your final run." : "Confirm the tank is empty to hand it over for cleaning."}
              </p>
            </div>
            <CompleteBatchButton batchId={id} vessel={batch.vessel} remainingL={remainingL} alreadyClosed={!canPlan}
              hasUnfilledPlan={canPlan && Object.entries(targets).some(([productId, planned]) => planned > (progress.unitsByProduct[productId] ?? 0))} />
          </CardContent>
        </Card>
      )}
      {batch.emptiedAt && <TankCleaningHandoff batchId={batch.id} companyId={companyId} />}
    </div>
  );
}
