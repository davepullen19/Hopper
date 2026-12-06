import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatNumber } from "@/lib/utils";
import { getBatchIngredientState } from "@/lib/batch-ingredients";
import { prisma } from "@/lib/db";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { BatchProgress } from "./batch-progress";
import { BatchActions } from "./batch-actions";
import { getBatch } from "./get-batch";

export default async function BatchOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { batch, companyId } = await getBatch((await params).id);
  const showPackaging = batch.status === "CONDITIONING" || batch.status === "PACKAGED";
  const [ingredientState, progress] = await Promise.all([
    getBatchIngredientState(companyId, batch),
    showPackaging && batch.actualVolume !== null ? getPackagingProgress(prisma, companyId, batch.id) : null,
  ]);
  const remainingL = progress ? remainingBeer(batch.actualVolume, progress) : null;

  return (
    <div className="space-y-4">
      <BatchProgress batchId={batch.id} status={batch.status} remainingL={remainingL} ingredientState={ingredientState} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            <Detail label="Product" value={batch.product?.name ?? "—"} />
            <Detail label="Recipe" value={batch.recipe?.name ?? "—"} />
            <Detail label="Vessel" value={batch.vessel ?? "—"} />
            <Detail
              label="Planned volume"
              value={`${formatNumber(batch.plannedVolume)} L`}
            />
            <Detail
              label="Actual volume"
              value={
                batch.actualVolume != null
                  ? `${formatNumber(batch.actualVolume)} L`
                  : "—"
              }
            />
            <Detail label="Brew date" value={formatDate(batch.brewDate)} />
            <Detail label="Planned packaging date" value={batch.plannedPackageDate?.toISOString().slice(0, 10) ?? "—"} />
            <Detail label="Package date" value={formatDate(batch.packageDate)} />
          </CardContent>
          {batch.notes && (
            <CardContent className="pt-0 text-sm text-muted-foreground">
              {batch.notes}
            </CardContent>
          )}
        </Card>
        <BatchActions batchId={batch.id} status={batch.status} />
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
