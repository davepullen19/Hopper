import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import { previewBatchCode } from "@/lib/brewery-codes";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { BatchesClient } from "./batches-client";

export const dynamic = "force-dynamic";

export default async function BatchesPage() {
  const { companyId } = await requireWebUser();
  const [batches, recipes, products, nextBatchCode, tanks] = await Promise.all([
    prisma.batch.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        plannedVolume: true,
        actualVolume: true,
        brewDate: true,
        plannedPackageDate: true,
        vessel: true,
        notes: true,
        recipeId: true,
        productId: true,
        product: { select: { name: true } },
      },
    }),
    prisma.recipe.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, productId: true, targetBatchVolume: true },
    }),
    prisma.product.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    previewBatchCode(companyId),
    prisma.tank.findMany({
      where: { companyId },
      orderBy: { code: "asc" },
      select: { code: true, capacityL: true, inService: true, cleaningDueAt: true, paaCompletedAt: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title="Batches"
        description="Production runs. Every action writes a batch event."
        action={<Link href="/settings/brewery" className="text-sm underline">Tanks &amp; QR labels</Link>}
      />
      <BatchesClient batches={batches} recipes={recipes} products={products} nextBatchCode={nextBatchCode} tanks={tanks} />
    </div>
  );
}
