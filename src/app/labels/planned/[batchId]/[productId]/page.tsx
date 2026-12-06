import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PrintableStockLabels } from "@/components/printable-stock-labels";
import { QrLabel } from "@/components/qr-label";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getPackagingProgress } from "@/lib/production";

export default async function PlannedStockLabel({ params }: { params: Promise<{ batchId: string; productId: string }> }) {
  const { companyId } = await requireWebUser();
  const { batchId, productId } = await params;
  const [batch, product, requestHeaders] = await Promise.all([
    prisma.batch.findUnique({
      where: { id: batchId, companyId },
      select: { code: true, status: true, emptiedAt: true, packagingTargets: true },
    }),
    prisma.product.findUnique({ where: { id: productId, companyId }, select: { name: true, unitSize: true, packageType: true } }),
    headers(),
  ]);
  if (!batch || !product || product.packageType === "DRAFT" || batch.emptiedAt || batch.status === "COMPLETE" || batch.status === "DUMPED") notFound();
  const targets = batch.packagingTargets;
  const target = targets && typeof targets === "object" && !Array.isArray(targets) ? targets[productId] : null;
  if (typeof target !== "number" || target <= 0) notFound();

  const progress = await getPackagingProgress(prisma, companyId, batchId);
  const quantity = target - (progress.unitsByProduct[productId] ?? 0);
  if (quantity <= 0) notFound();
  const host = requestHeaders.get("host");
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
  const protocol = forwardedProtocol === "http" || (!forwardedProtocol && process.env.NODE_ENV === "development") ? "http" : "https";
  if (!host) notFound();
  const batchPath = `/batches/${batchId}`;
  const url = new URL(batchPath, `${protocol}://${host}`);

  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <Link className="text-sm underline" href={`${batchPath}/packaging`}>Back to packaging</Link>
        <h1 className="text-2xl font-semibold">Planned packaging labels</h1>
        <p className="text-sm text-muted-foreground">The QR code opens the batch in Hopper. Confirm packaging to record stock and generate the lot label.</p>
      </div>
      <PrintableStockLabels quantity={quantity}>
        <QrLabel title={product.name} detail={`${product.unitSize} · Batch ${batch.code}`} payload={url.href} eager />
      </PrintableStockLabels>
    </div>
  );
}
