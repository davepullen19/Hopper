import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { StockMovementsClient } from "./stock-movements-client";

export const dynamic = "force-dynamic";

export default async function StockMovementsPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { companyId } = await requireWebUser();
  const { item } = await searchParams;
  const movements = await prisma.stockMovement.findMany({
    where: { companyId, inventoryItemId: typeof item === "string" && item ? item : undefined },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      inventoryItem: { select: { name: true, unitOfMeasure: true } },
      batch: { select: { id: true, code: true } },
      order: { select: { id: true, orderNumber: true } },
    },
  });

  const rows = movements.map((m) => ({
    id: m.id,
    createdAt: m.createdAt,
    itemName: m.inventoryItem.name,
    unit: m.inventoryItem.unitOfMeasure,
    type: m.type,
    quantity: m.quantity,
    notes: m.notes,
    batchId: m.batch?.id ?? null,
    batchCode: m.batch?.code ?? null,
    orderId: m.order?.id ?? null,
    orderNumber: m.order?.orderNumber ?? null,
  }));

  return (
    <div>
      <PageHeader
        title="Stock Movements"
        description={item ? "The latest 500 changes for this inventory item." : "The latest 500 changes to available stock."}
      />
      <StockMovementsClient movements={rows} />
    </div>
  );
}
