import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { readReceipt, readStockDetails } from "@/lib/inventory-details";
import { formatCurrency, formatDate, formatNumber, humanize } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddStockButton } from "../add-stock-button";
import { InventoryDetailsForm } from "./inventory-details-form";

export default async function InventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { companyId } = await requireWebUser();
  const item = await prisma.inventoryItem.findUnique({
    where: { id, companyId },
    include: { recipeIngredients: {
      where: { companyId },
      select: { recipe: { select: { id: true, name: true } }, quantity: true },
      orderBy: { recipe: { name: "asc" } },
    } },
  });
  if (!item) notFound();

  const [movements, ingredients] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { companyId, inventoryItemId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
      select: { id: true, type: true, quantity: true, notes: true, createdAt: true, receipt: true },
    }),
    item.type === "RAW" ? prisma.inventoryItem.findMany({
      where: { companyId, id: { not: id }, type: "RAW" },
      select: { id: true, name: true, unitOfMeasure: true },
      orderBy: { name: "asc" },
    }) : [],
  ]);
  const history = movements.map((movement) => ({ ...movement, delivery: readReceipt(movement.receipt) }));
  const low = item.reorderThreshold > 0 && item.currentQuantity <= item.reorderThreshold;
  const details = readStockDetails(item.stockDetails);
  const quantity = (value: number) => `${formatNumber(value, 4)} ${item.unitOfMeasure}`;

  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-muted-foreground hover:underline">Inventory</Link>
      <PageHeader title={item.name} description={[humanize(item.type), item.category].join(" · ")} action={<AddStockButton item={item} />} />
      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">On hand</p>
            <div className="flex items-center gap-2">
              <p className="text-xl font-semibold tabular-nums">{quantity(item.currentQuantity)}</p>
              {low && <Badge variant="warning">Low stock</Badge>}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Reorder at</p>
            <p className="font-medium">{item.reorderThreshold > 0 ? quantity(item.reorderThreshold) : "Not set"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Default supplier</p>
            <p className="font-medium">{item.supplier || "Not set"}</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle>Stock history</CardTitle>
          <Link href={`/stock-movements?item=${id}`} className="text-sm text-muted-foreground hover:underline">View stock movements</Link>
        </CardHeader>
        <CardContent>
          {history.length ? <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Movement</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Supplier / lot</TableHead>
                <TableHead>Expiry / location</TableHead>
                <TableHead>Cost per {item.unitOfMeasure}</TableHead>
                <TableHead>Note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map(({ id, createdAt, type, quantity: delta, notes, delivery }) => (
                <TableRow key={id}>
                  <TableCell className="whitespace-nowrap">{formatDate(createdAt)}</TableCell>
                  <TableCell>{delivery ? "Stock received" : humanize(type)}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{delta > 0 && "+"}{quantity(delta)}</TableCell>
                  <TableCell>{[delivery?.supplier, delivery?.lotCode].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell>{[delivery?.expiryDate && formatDate(delivery.expiryDate, "UTC"), delivery?.location].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell>{formatCurrency(delivery?.unitCost)}</TableCell>
                  <TableCell>{notes || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table> : <p className="text-sm text-muted-foreground">No stock movements yet.</p>}
        </CardContent>
      </Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <InventoryDetailsForm itemId={id} unit={item.unitOfMeasure} details={details} ingredients={ingredients} raw={item.type === "RAW"} />
        <Card>
          <CardHeader><CardTitle>Used in recipes</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {item.recipeIngredients.length ? item.recipeIngredients.map(({ recipe, quantity: amount }) => (
              <div key={recipe.id} className="flex flex-wrap justify-between gap-2">
                <Link href={`/recipes?recipe=${recipe.id}`} className="hover:underline">{recipe.name}</Link>
                <span className="text-muted-foreground">{quantity(amount)}</span>
              </div>
            )) : <p className="text-muted-foreground">No recipes currently use this item.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
