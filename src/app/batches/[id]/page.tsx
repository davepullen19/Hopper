import { requireWebUser } from "@/lib/auth";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { prisma } from "@/lib/db";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { BatchStatusBadge, MovementTypeBadge } from "@/components/status-badge";
import { formatDate, formatDateTime, formatNumber, humanize } from "@/lib/utils";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { ProductionControls } from "./production-controls";
import { BatchActions } from "./batch-actions";

export const dynamic = "force-dynamic";

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { companyId } = await requireWebUser();
  const { id } = await params;

  const [batch, products, packagingItems, tanks] = await Promise.all([
    prisma.batch.findUnique({
      where: { companyId, id },
      include: {
        recipe: {
          include: {
            ingredients: {
              include: { inventoryItem: { select: { name: true, unitOfMeasure: true } } },
            },
          },
        },
        product: { select: { name: true } },
      },
    }),
    prisma.product.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitSize: true },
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
  ]);

  if (!batch) notFound();

  const progress = await getPackagingProgress(prisma, companyId, id);
  const savedTargets = batch.packagingTargets;
  const targets = savedTargets && typeof savedTargets === "object" && !Array.isArray(savedTargets)
    ? Object.fromEntries(Object.entries(savedTargets).filter((entry): entry is [string, number] => typeof entry[1] === "number"))
    : {};
  const canPlan = !batch.emptiedAt && batch.status !== "COMPLETE" && batch.status !== "DUMPED";
  const destinations = tanks.filter((tank) =>
    tank.code !== batch.vessel?.trim().toUpperCase() && (!tank.cleaningDueAt || tank.paaCompletedAt)
  );

  const scale =
    batch.recipe && batch.recipe.targetBatchVolume > 0
      ? batch.plannedVolume / batch.recipe.targetBatchVolume
      : 1;

  return (
    <div>
      <Link
        href="/batches"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Batches
      </Link>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              {batch.code}
            </h1>
            <BatchStatusBadge status={batch.status} />
          </div>
          <p className="text-sm text-muted-foreground">{batch.name}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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

          {batch.recipe && (
            <Card>
              <CardHeader>
                <CardTitle>
                  Recipe ingredients{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    (scaled {scale.toFixed(2)}×)
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ingredient</TableHead>
                      <TableHead className="text-right">Per recipe</TableHead>
                      <TableHead className="text-right">This batch</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batch.recipe.ingredients.map((ing) => (
                      <TableRow key={ing.id}>
                        <TableCell>{ing.inventoryItem.name}</TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {formatNumber(ing.quantity)}{" "}
                          {ing.inventoryItem.unitOfMeasure}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatNumber(ing.quantity * scale)}{" "}
                          {ing.inventoryItem.unitOfMeasure}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          <Suspense fallback={<HistoryLoading label="Loading stock movements…" />}>
            <BatchMovements batchId={batch.id} />
          </Suspense>
        </div>

        <div className="space-y-6">
          <BatchActions
            batchId={batch.id}
            status={batch.status}
            hasRecipe={!!batch.recipe}
            defaultProductId={batch.productId}
            plannedVolume={batch.plannedVolume}
            hasVessel={!!batch.vessel}
            emptied={!!batch.emptiedAt}
            products={products}
            packagingItems={packagingItems}
          />

          <ProductionControls
            batchId={batch.id}
            vessel={batch.vessel}
            remainingL={remainingBeer(batch.actualVolume, progress)}
            products={products}
            tanks={destinations}
            targets={targets}
            packaged={{ ...progress.unitsByProduct }}
            canPlan={canPlan}
            canTransfer={canPlan && batch.status !== "PLANNED" && destinations.length > 0}
            canEmpty={!batch.emptiedAt && !!batch.vessel?.trim() && batch.status !== "PLANNED"}
          />

          <Suspense fallback={<HistoryLoading label="Loading event timeline…" />}>
            <BatchTimeline batchId={batch.id} />
          </Suspense>
        </div>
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

async function BatchMovements({ batchId }: { batchId: string }) {
  const { companyId } = await requireWebUser();
  const movements = await prisma.stockMovement.findMany({
    where: { companyId, batchId },
    orderBy: { createdAt: "desc" },
    include: {
      inventoryItem: { select: { name: true, unitOfMeasure: true, product: { select: { packageType: true } } } },
    },
  });
  const lots = movements.filter(({ type, inventoryItem }) =>
    type === "PRODUCE" && (inventoryItem.product?.packageType === "CASK" || inventoryItem.product?.packageType === "KEG")
  );

  return (
    <>
      {lots.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Packaging lot labels</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            {lots.map((movement) => (
              <Link key={movement.id} className="text-sm underline" href={`/labels/lots/${movement.id}`} prefetch={false}>
                {movement.inventoryItem.name} · {movement.quantity} units · {formatDateTime(movement.createdAt)}
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Stock movements</CardTitle>
        </CardHeader>
        <CardContent>
          {movements.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No stock movements for this batch yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDateTime(m.createdAt)}
                    </TableCell>
                    <TableCell>{m.inventoryItem.name}</TableCell>
                    <TableCell>
                      <MovementTypeBadge type={m.type} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant={m.quantity >= 0 ? "success" : "warning"}
                      >
                        {m.quantity >= 0 ? "+" : ""}
                        {formatNumber(m.quantity)}{" "}
                        {m.inventoryItem.unitOfMeasure}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}

async function BatchTimeline({ batchId }: { batchId: string }) {
  const { companyId } = await requireWebUser();
  const events = await prisma.batchEvent.findMany({
    where: { companyId, batchId },
    orderBy: { createdAt: "desc" },
    select: { id: true, type: true, createdAt: true, notes: true },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Event timeline</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          {events.map((e) => (
            <li key={e.id} className="border-l-2 pl-4">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{humanize(e.type)}</Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(e.createdAt)}
                </span>
              </div>
              {e.notes && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {e.notes}
                </p>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function HistoryLoading({ label }: { label: string }) {
  return (
    <Card>
      <CardContent className="pt-6 text-sm text-muted-foreground" role="status">{label}</CardContent>
    </Card>
  );
}
