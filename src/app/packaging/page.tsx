import Form from "next/form";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { printablePackagingLotWhere } from "@/lib/traceability";
import { formatDateTime, formatNumber } from "@/lib/utils";

const pageSize = 50;

function dateBoundary(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const utc = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== value) return;
  return new Date(`${value}T00:00:00`);
}

type Filters = { batch?: string; product?: string; from?: string; to?: string; page?: string };

export default async function PackagingPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const { companyId } = await requireWebUser();
  const filters = await searchParams;
  const from = dateBoundary(filters.from);
  const to = dateBoundary(filters.to);
  const reversedDates = from && to && from > to;
  if (to) to.setDate(to.getDate() + 1); // Include the entire end date.

  const [products, batches] = await Promise.all([
    prisma.product.findMany({
      where: { companyId },
      select: { id: true, name: true, unitSize: true },
      orderBy: [{ name: "asc" }, { unitSize: "asc" }],
    }),
    prisma.batch.findMany({
      where: { companyId, movements: { some: { companyId, type: "PRODUCE", inventoryItem: { companyId, type: "FINISHED_GOODS" } } } },
      select: { id: true, code: true, name: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ]);
  const product = products.find(({ id }) => id === filters.product)?.id;
  const batch = batches.find(({ id }) => id === filters.batch)?.id;
  const where: Prisma.StockMovementWhereInput = {
    companyId,
    type: "PRODUCE",
    batchId: batch ?? { not: null },
    inventoryItem: { companyId, type: "FINISHED_GOODS", ...(product ? { productId: product } : {}) },
    createdAt: { gte: from, lt: to },
  };

  const requestedPage = Number(filters.page);
  const count = reversedDates ? 0 : await prisma.stockMovement.count({ where });
  const lastPage = Math.max(1, Math.ceil(count / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(lastPage, Math.max(1, requestedPage)) : 1;
  const runs = count === 0 ? [] : await prisma.stockMovement.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      createdAt: true,
      quantity: true,
      batch: { select: { id: true, code: true } },
      inventoryItem: { select: { id: true, name: true, product: { select: { name: true, unitSize: true, packageType: true } } } },
      dispatchLots: {
        where: { companyId, order: { companyId } },
        orderBy: { createdAt: "desc" },
        select: { quantity: true, order: { select: { id: true, orderNumber: true } } },
      },
    },
  });

  function pageHref(nextPage: number) {
    const query = new URLSearchParams({ page: String(nextPage) });
    if (batch) query.set("batch", batch);
    if (product) query.set("product", product);
    if (from && filters.from) query.set("from", filters.from);
    if (to && filters.to) query.set("to", filters.to);
    return `/packaging?${query}`;
  }

  return (
    <div>
      <PageHeader title="Packaging" description="See what was packaged across batches and which orders received it." />
      <Form key={JSON.stringify([batch, product, filters.from, filters.to])} action="/packaging" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Batch
          <select name="batch" defaultValue={batch ?? ""} className="h-9 max-w-full rounded-md border bg-background px-3">
            <option value="">All batches</option>
            {batches.map(({ id, code, name }) => <option key={id} value={id}>{code} · {name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Product
          <select name="product" defaultValue={product ?? ""} className="h-9 max-w-full rounded-md border bg-background px-3">
            <option value="">All products</option>
            {products.map(({ id, name, unitSize }) => <option key={id} value={id}>{name} · {unitSize}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          From
          <Input type="date" name="from" defaultValue={from ? filters.from : undefined} />
        </label>
        <label className="grid gap-1 text-sm">
          To
          <Input type="date" name="to" defaultValue={to ? filters.to : undefined} />
        </label>
        <Button type="submit">Apply filters</Button>
        {(batch || product || from || to) && <Button asChild variant="ghost"><Link href="/packaging">Clear filters</Link></Button>}
      </Form>
      {reversedDates ? (
        <p className="text-sm text-destructive">The end date must be on or after the start date.</p>
      ) : runs.length === 0 ? (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          {batch || product || from || to ? "No packaging runs match these filters." : "No packaging runs recorded yet."}
        </p>
      ) : (
        <>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Packaged on</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead className="text-right">Units packaged</TableHead>
                  <TableHead>Recorded orders</TableHead>
                  <TableHead>Labels</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => {
                  const item = run.inventoryItem;
                  const packageType = item.product?.packageType;
                  const orders = new Map<string, { number: string; units: number }>();
                  for (const { order, quantity } of run.dispatchLots) {
                    orders.set(order.id, { number: order.orderNumber, units: (orders.get(order.id)?.units ?? 0) + quantity });
                  }
                  return (
                    <TableRow key={run.id}>
                      <TableCell className="whitespace-nowrap">{formatDateTime(run.createdAt)}</TableCell>
                      <TableCell>
                        <Link className="font-medium underline" href={`/inventory?item=${item.id}`}>{item.product?.name ?? item.name}</Link>
                        {item.product && <span className="block text-xs text-muted-foreground">{item.product.unitSize}</span>}
                      </TableCell>
                      <TableCell>{run.batch && <Link className="underline" href={`/batches/${run.batch.id}`}>{run.batch.code}</Link>}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(run.quantity)}</TableCell>
                      <TableCell>
                        {orders.size === 0 ? <span className="text-muted-foreground">None recorded</span> : (
                          <ul className="space-y-1">
                            {Array.from(orders, ([id, order]) => (
                              <li key={id}><Link className="underline" href={`/orders/${id}`}>{order.number}</Link> · {formatNumber(order.units)} units</li>
                            ))}
                          </ul>
                        )}
                      </TableCell>
                      <TableCell>
                        {run.batch && packageType && printablePackagingLotWhere.inventoryItem.product.packageType.in.some((type) => type === packageType) && (
                          <Link className="whitespace-nowrap underline" href={`/labels/lots/${run.id}`} prefetch={false}>Reprint labels</Link>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {lastPage > 1 && (
            <nav aria-label="Packaging pages" className="mt-4 flex flex-wrap items-center gap-3">
              {page > 1 && <Button asChild size="sm" variant="outline"><Link href={pageHref(page - 1)}>Previous</Link></Button>}
              <span className="text-sm text-muted-foreground">Page {page} of {lastPage}</span>
              {page < lastPage && <Button asChild size="sm" variant="outline"><Link href={pageHref(page + 1)}>Next</Link></Button>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
