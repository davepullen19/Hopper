import Link from "next/link";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { InventoryClient } from "./inventory-client";

export const dynamic = "force-dynamic";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { companyId } = await requireWebUser();
  const { item } = await searchParams;
  const items = await prisma.inventoryItem.findMany({
    where: { companyId, ...(typeof item === "string" && item ? { id: item } : {}) },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Raw ingredients, packaging materials and finished goods. Quantities only change through stock movements."
      />
      {item && <Link href="/inventory" className="mb-4 inline-block text-sm font-medium underline">View all inventory</Link>}
      <InventoryClient items={items} />
    </div>
  );
}
