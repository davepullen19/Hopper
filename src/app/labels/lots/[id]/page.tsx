import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QrLabel } from "@/components/qr-label";
import { prisma } from "@/lib/db";
import { packagingLotWhere } from "@/lib/traceability";

export default async function LotLabel({ params }: { params: Promise<{ id: string }> }) {
  const { companyId } = await requireWebUser();
  const { id } = await params;
  const lot = await prisma.stockMovement.findFirst({
    where: { companyId, id, ...packagingLotWhere },
    include: {
      batch: true,
      inventoryItem: { include: { product: true } },
      dispatchLots: { include: { order: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!lot?.batch || !lot.inventoryItem.product) notFound();
  const product = lot.inventoryItem.product;
  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <Link className="text-sm underline" href={`/batches/${lot.batch.id}`}>Back to batch</Link>
        <h1 className="text-2xl font-semibold">Packaging lot label</h1>
        <p className="text-sm text-muted-foreground">
          {lot.quantity} {product.packageType.toLowerCase()} units. Print a copy of this label for each unit in the lot.
        </p>
      </div>
      <QrLabel title={`${lot.batch.code} · ${product.name} · ${product.packageType}`} payload={`HOPPER:LOT:${lot.id}`} />
      <div className="space-y-2 print:hidden">
        <h2 className="font-semibold">Dispatch history</h2>
        {lot.dispatchLots.length === 0 && <p className="text-sm text-muted-foreground">No dispatches recorded.</p>}
        {lot.dispatchLots.map((record) => (
          <p key={record.id} className="text-sm">
            <Link className="underline" href={`/orders/${record.orderId}`}>{record.order.orderNumber}</Link>
            {" · "}{record.quantity} units{" · "}{record.order.status.toLowerCase()}
          </p>
        ))}
      </div>
    </div>
  );
}
