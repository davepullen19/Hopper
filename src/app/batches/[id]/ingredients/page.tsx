import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { formatNumber } from "@/lib/utils";
import { getBatch } from "../get-batch";

export default async function BatchIngredientsPage({ params }: { params: Promise<{ id: string }> }) {
  const { batch, companyId } = await getBatch((await params).id);
  const recipe = batch.recipeId ? await prisma.recipe.findUnique({
    where: { companyId, id: batch.recipeId },
    include: { ingredients: { include: { inventoryItem: { select: { name: true, unitOfMeasure: true } } } } },
  }) : null;

  if (!recipe) return <p className="rounded-lg border p-5 text-sm text-muted-foreground">No recipe linked to this batch.</p>;
  const scale = recipe.targetBatchVolume > 0 ? batch.plannedVolume / recipe.targetBatchVolume : 1;

  return (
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
            {recipe.ingredients.map((ing) => (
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
  );
}
