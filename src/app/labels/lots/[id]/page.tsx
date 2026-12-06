import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QrLabel } from "@/components/qr-label";
import { prisma } from "@/lib/db";
import { printablePackagingLotWhere } from "@/lib/traceability";
import { headers } from "next/headers";
import { PrintableStockLabels } from "@/components/printable-stock-labels";

export default async function LotLabel({ params }: { params: Promise<{ id: string }> }) {
  const { companyId } = await requireWebUser();
  const { id } = await params;
  const lot = await prisma.stockMovement.findFirst({
    where: { ...printablePackagingLotWhere, companyId, id },
    include: {
      batch: true,
      inventoryItem: { include: { product: true } },
      dispatchLots: { include: { order: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!lot?.batch || !lot.inventoryItem.product) notFound();
  const product = lot.inventoryItem.product;
  const dispatchable = product.packageType === "CASK" || product.packageType === "KEG";
  let payload = `HOPPER:LOT:${lot.id}`;
  if (!dispatchable) {
    const requestHeaders = await headers();
    const host = requestHeaders.get("host");
    const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
    const protocol = forwardedProtocol === "http" || (!forwardedProtocol && process.env.NODE_ENV === "development") ? "http" : "https";
    if (!host) notFound();
    payload = new URL(`/batches/${lot.batch.id}`, `${protocol}://${host}`).href;
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <Link className="text-sm underline" href={`/batches/${lot.batch.id}/packaging`}>Back to packaging</Link>
        <h1 className="text-2xl font-semibold">Packaging lot label</h1>
        <p className="text-sm text-muted-foreground">
          {lot.quantity} units packaged. {dispatchable ? "Scan with Hopper to look up the lot." : "The QR code opens the batch in Hopper."}
        </p>
      </div>
      <PrintableStockLabels quantity={lot.quantity}>
        <QrLabel title={product.name} detail={`${product.unitSize} · Batch ${lot.batch.code}`} payload={payload} eager />
      </PrintableStockLabels>
      {dispatchable && <div className="space-y-2 print:hidden">
        <h2 className="font-semibold">Dispatch history</h2>
        {lot.dispatchLots.length === 0 && <p className="text-sm text-muted-foreground">No dispatches recorded.</p>}
        {lot.dispatchLots.map((record) => (
          <p key={record.id} className="text-sm">
            <Link className="underline" href={`/orders/${record.orderId}`}>{record.order.orderNumber}</Link>
            {" · "}{record.quantity} units{" · "}{record.order.status.toLowerCase()}
          </p>
        ))}
      </div>}
    </div>
  );
}
