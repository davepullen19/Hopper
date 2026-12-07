import { ACTIVE_BATCH_STATUSES } from "@/lib/batches";
import { listClosedBatches, RECENT_COMPLETED_BATCHES } from "@/lib/batch-history";
import { ClosedBatchesTable } from "./closed-batches-table";
import { getBrewDate, getTankTiming, tankTimingEvents, formatTankAge, hasActiveTank } from "@/lib/batch-timing";
import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import { previewBatchCode } from "@/lib/brewery-codes";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { BatchesNavigation } from "./batches-navigation";
import { BatchesClient } from "./batches-client";

export async function BatchesList({ view }: { view: "active" | "planned" }) {
  const { companyId } = await requireWebUser();
  const [batches, recipes, products, nextBatchCode, tanks, completed] = await Promise.all([
    prisma.batch.findMany({
      where: { companyId, status: { in: ACTIVE_BATCH_STATUSES } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        plannedVolume: true,
        actualVolume: true,
        brewDate: true,
        emptiedAt: true,
        events: tankTimingEvents,
        plannedPackageDate: true,
        vessel: true,
        notes: true,
        recipeId: true,
        recipe: { select: { name: true } },
        productId: true,
        product: { select: { name: true } },
      },
    }),
    prisma.recipe.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, productId: true },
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
    view === "active" ? listClosedBatches(companyId, { limit: RECENT_COMPLETED_BATCHES, completedOnly: true }) : [],
  ]);

  const now = Date.now();
  const rows = batches.map(({ events, ...batch }) => ({
    ...batch,
    displayBrewDate: getBrewDate({ ...batch, events }),
    activeTank: hasActiveTank(batch),
    tankAge: formatTankAge(getTankTiming({ ...batch, events }), now),
  }));

  return (
    <div>
      <PageHeader
        title="Batches"
        description="Production runs. Every action writes a batch event."
        action={<Link href="/settings/brewery" className="text-sm underline">Tanks &amp; QR labels</Link>}
      />
      <BatchesNavigation active={view} />
      <BatchesClient view={view} batches={rows} recipes={recipes} products={products} nextBatchCode={nextBatchCode} tanks={tanks} />
      {view === "active" && <section className="mt-8 space-y-3" aria-labelledby="recent-completed">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="recent-completed" className="text-base font-semibold">Recently completed</h2>
          <Link className="text-sm underline-offset-4 hover:underline" href="/batches/history">View batch history</Link>
        </div>
        <ClosedBatchesTable batches={completed} empty="No batches completed yet." />
      </section>}
    </div>
  );
}
