import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { printablePackagingLotWhere } from "@/lib/traceability";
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
      select: { id: true, name: true, unitSize: true, packageType: true, inventoryItem: { select: { id: true } } },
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

  return (
    <div className="space-y-4">
      {canPlan && <PackageBatchDialog
        batchId={batch.id}
        defaultProductId={batch.productId}
        hasVessel={!!batch.vessel}
        products={products}
        packagingItems={packagingItems}
      />}
    <ProductionControls
      batchId={batch.id}
      vessel={batch.vessel}
      remainingL={remainingBeer(batch.actualVolume, progress)}
      products={products}
      tanks={destinations}
      targets={targets}
      packaged={{ ...progress.unitsByProduct }}
      labelLots={packagingLots.flatMap((lot) => lot.inventoryItem.product ? [{
        id: lot.id, productId: lot.inventoryItem.product.id, quantity: lot.quantity, date: formatDateTime(lot.createdAt),
      }] : [])}
      canPlan={canPlan}
      canTransfer={canPlan && batch.status !== "PLANNED" && destinations.length > 0}
      canEmpty={!batch.emptiedAt && !!batch.vessel?.trim() && batch.status !== "PLANNED"}
    />
    </div>
  );
}
