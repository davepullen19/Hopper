import Link from "next/link";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { RecipesClient } from "./recipes-client";

export const dynamic = "force-dynamic";

export default async function RecipesPage({ searchParams }: { searchParams: Promise<{ recipe?: string }> }) {
  const { companyId } = await requireWebUser();
  const { recipe } = await searchParams;
  const [recipes, products, inventoryItems] = await Promise.all([
    prisma.recipe.findMany({
      where: { companyId, id: typeof recipe === "string" && recipe ? recipe : undefined },
      orderBy: { name: "asc" },
      include: {
        product: { select: { name: true } },
        ingredients: {
          include: { inventoryItem: { select: { name: true, unitOfMeasure: true } } },
        },
      },
    }),
    prisma.product.findMany({
      where: { companyId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.inventoryItem.findMany({
      where: { companyId, type: { in: ["RAW", "PACKAGING"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitOfMeasure: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title="Recipes"
        description="Bills of materials — what a batch consumes."
      />
      {recipe && <Link href="/recipes" className="mb-4 inline-block text-sm font-medium underline">View all recipes</Link>}
      <RecipesClient
        recipes={recipes}
        products={products}
        inventoryItems={inventoryItems}
      />
    </div>
  );
}
