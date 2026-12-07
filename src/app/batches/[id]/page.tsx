import { TankCleaningHandoff } from "./tank-cleaning-handoff";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatNumber } from "@/lib/utils";
import { getBatchIngredientState } from "@/lib/batch-ingredients";
import { formatTankAge, getBrewDate, getTankTiming, hasActiveTank, tankTimingEvents } from "@/lib/batch-timing";
import { isReadyToPackage } from "@/lib/batch-status";
import { prisma } from "@/lib/db";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { BatchProgress } from "./batch-progress";
import { BatchActions } from "./batch-actions";
import { getBatch } from "./get-batch";

export default async function BatchOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { batch, companyId } = await getBatch((await params).id);
  const activeTank = hasActiveTank(batch);
  const showPackaging = isReadyToPackage(batch.status);
  const [ingredientState, progress, events] = await Promise.all([
    getBatchIngredientState(companyId, batch),
    showPackaging ? getPackagingProgress(prisma, companyId, batch.id) : null,
    activeTank || (!batch.brewDate && batch.status !== "PLANNED") ? prisma.batchEvent.findMany({
      ...tankTimingEvents,
      where: { ...tankTimingEvents.where, companyId, batchId: batch.id },
    }) : [],
  ]);
  const tankAge = formatTankAge(getTankTiming({ ...batch, events }));
  const remainingL = progress ? remainingBeer(batch.actualVolume, progress) : null;

  return (
    <div className="space-y-4">
      <BatchProgress batchId={batch.id} status={batch.status} vessel={batch.vessel} actualVolume={batch.actualVolume} remainingL={remainingL} yieldProgress={progress && { packagedL: progress.packagedL, lossL: progress.lossL, volumeKnown: progress.volumeKnown }} ingredientState={ingredientState} />
      {batch.emptiedAt && <TankCleaningHandoff batchId={batch.id} companyId={companyId} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            <Detail label="Product" value={batch.product?.name ?? "—"} />
            <Detail label="Recipe" value={batch.recipe?.name ?? "—"} />
            <Detail label="Tank" value={batch.vessel ?? "Unassigned"} />
            <Detail label={batch.status === "PLANNED" ? "Planned brew date" : "Brew date"} value={formatDate(getBrewDate({ ...batch, events }), "UTC")} />
            {activeTank && <Detail label="Time in current tank" value={tankAge ?? "Start unknown"} />}
            <Detail
              label="Planned volume"
              value={`${formatNumber(batch.plannedVolume)} L`}
            />
            {!showPackaging && batch.actualVolume !== null && (
              <Detail label="Actual yield" value={`${formatNumber(batch.actualVolume, 3)} L`} />
            )}
            <Detail label="Planned packaging date" value={batch.plannedPackageDate?.toISOString().slice(0, 10) ?? "—"} />
            <Detail label="Package date" value={formatDate(batch.packageDate)} />
          </CardContent>
          {batch.notes && (
            <CardContent className="pt-0 text-sm text-muted-foreground">
              {batch.notes}
            </CardContent>
          )}
        </Card>
        <BatchActions batchId={batch.id} status={batch.status} nickname={batch.name} recipeName={batch.recipe?.name} />
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-0.5 font-medium">{value}</p>
    </div>
  );
}
