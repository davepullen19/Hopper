import { TankCleaning } from "@/components/tank-cleaning";
import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import {
  FlaskConical,
  AlertTriangle,
  PackageCheck,
  ShoppingCart,
} from "lucide-react";

import { prisma } from "@/lib/db";
import { orderStock } from "@/lib/order-stock";
import { batchSubtitle } from "@/lib/batch-label";
import { ACTIVE_BATCH_STATUSES } from "@/lib/batches";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { BatchStatusBadge, MovementTypeBadge, OrderStatusBadge } from "@/components/status-badge";
import { formatDateTime, formatNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { companyId } = await requireWebUser();
  const [
    activeBatches,
    lowStock,
    finishedGoods,
    openOrders,
    tanks,
    recentMovements,
  ] = await Promise.all([
    prisma.batch.findMany({
      where: { companyId, status: { in: ACTIVE_BATCH_STATUSES } },
      orderBy: { createdAt: "desc" },
      include: { recipe: { select: { name: true } } },
    }),
    prisma.$queryRaw<
      { id: string; name: string; currentQuantity: number; reorderThreshold: number; unitOfMeasure: string }[]
    >`SELECT id, name, "currentQuantity", "reorderThreshold", "unitOfMeasure"
       FROM "InventoryItem"
       WHERE "companyId" = ${companyId} AND "reorderThreshold" > 0 AND "currentQuantity" <= "reorderThreshold"
       ORDER BY ("currentQuantity" - "reorderThreshold") ASC`,
    prisma.inventoryItem.findMany({
      where: { companyId, type: "FINISHED_GOODS", currentQuantity: { gt: 0 } },
      orderBy: { currentQuantity: "desc" },
    }),
    prisma.order.findMany({
      where: { companyId, status: { in: ["DRAFT", "CONFIRMED", "ALLOCATED"] } },
      include: { customer: true, lineItems: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tank.findMany({ where: { companyId }, orderBy: { code: "asc" } }),
    prisma.stockMovement.findMany({
      where: { companyId },
      take: 10,
      orderBy: { createdAt: "desc" },
      include: { inventoryItem: true },
    }),
  ]);

  const now = new Date();
  const today = dateKey(now);
  const upcomingEnd = dateKey(new Date(now.getTime() + 14 * 86_400_000));
  const tanksByCode = new Map(tanks.map((tank) => [tank.code, tank]));
  const available = new Map(finishedGoods.flatMap((item) =>
    item.productId ? [[item.productId, item.currentQuantity] as const] : []
  ));
  const orders = openOrders.map((order) => ({
    ...order,
    shortUnits: order.status === "CONFIRMED"
      ? orderStock(order.lineItems, available).totals.awaitingStock
      : 0,
  }));
  const work: WorkItem[] = [];

  for (const batch of activeBatches) {
    const tank = tanksByCode.get(batch.vessel?.trim().toUpperCase() ?? "");
    const tankIssue = tank?.inService === false ? "Tank out of service" :
      tank?.cleaningDueAt && !tank.paaCompletedAt ? "Tank needs cleaning" : undefined;
    const name = [batch.code, batchSubtitle(batch), batch.vessel].filter(Boolean).join(" · ");
    const href = `/batches/${batch.id}`;
    if (batch.status === "PLANNED" && batch.brewDate) {
      work.push({ kind: "Brew", date: dateKey(batch.brewDate), name, href, action: "Open batch", issue: tankIssue });
    }
    if (batch.plannedPackageDate) {
      work.push({ kind: "Package", date: dateKey(batch.plannedPackageDate), name, href, action: "Open batch", issue: tankIssue });
    }
  }

  for (const order of orders) {
    if (order.status === "DRAFT" || !order.requestedDeliveryDate) continue;
    work.push({
      kind: "Delivery",
      date: dateKey(order.requestedDeliveryDate),
      name: `${order.orderNumber} · ${order.customer.name}`,
      href: `/orders/${order.id}`,
      action: "Open order",
      issue: order.shortUnits > 0 ? `${order.shortUnits} units short` : undefined,
    });
  }

  work.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const due = work.filter((item) => item.date <= today);
  const upcoming = work.filter((item) => item.date > today && item.date <= upcomingEnd);
  const undatedShortages = orders.filter((order) => order.shortUnits > 0 && !order.requestedDeliveryDate);
  const unavailableTanks = tanks.filter((tank) => !tank.inService || (tank.cleaningDueAt && !tank.paaCompletedAt));
  const lowStockPreview = lowStock.slice(0, 5);
  const tankOccupants = new Map<string, typeof activeBatches>();
  for (const batch of activeBatches) {
    if (batch.status === "PLANNED" || !batch.vessel?.trim()) continue;
    const code = batch.vessel.trim().toUpperCase();
    const occupants = tankOccupants.get(code) ?? [];
    occupants.push(batch);
    tankOccupants.set(code, occupants);
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Scheduled production, deliveries, and stock."
      />

      {(undatedShortages.length > 0 || unavailableTanks.length > 0 || lowStock.length > 0) && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Needs attention</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {undatedShortages.map((order) => (
                <li key={order.id}>
                  <Link className="font-medium underline underline-offset-4" href={`/orders/${order.id}`}>{order.orderNumber}</Link>
                  <span className="text-muted-foreground"> · {order.customer.name} · </span>
                  <Badge variant="warning">{order.shortUnits} units short</Badge>
                </li>
              ))}
              {unavailableTanks.map((tank) => (
                <li key={tank.code}>
                  <Link className="font-medium underline underline-offset-4" href="#tanks">{tank.name} ({tank.code})</Link>
                  <span className="text-muted-foreground"> · {[!tank.inService && "Out of service", tank.cleaningDueAt && !tank.paaCompletedAt && "Needs cleaning"].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
              {lowStockPreview.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link className="font-medium underline underline-offset-4" href={`/inventory?item=${item.id}`}>{item.name}</Link>
                  <Badge variant="warning">Low inventory</Badge>
                  <span className="text-muted-foreground">
                    {formatNumber(item.currentQuantity)} {item.unitOfMeasure} available · Reorder at {formatNumber(item.reorderThreshold)} {item.unitOfMeasure}
                  </span>
                </li>
              ))}
            </ul>
            {lowStock.length > lowStockPreview.length && (
              <Link className="mt-3 inline-block text-sm font-medium underline underline-offset-4" href="#low-inventory">
                View all {lowStock.length} low inventory items
              </Link>
            )}
          </CardContent>
        </Card>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <WorkQueue title="Today and overdue" items={due} today={today} empty="No brewing, packaging, or deliveries due." />
        <WorkQueue title="Upcoming · next 14 days" items={upcoming} today={today} empty="No brewing, packaging, or deliveries scheduled." />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active batches"
          value={activeBatches.length}
          icon={FlaskConical}
          href="/batches"
        />
        <StatCard
          label="Low inventory items"
          value={lowStock.length}
          icon={AlertTriangle}
          href="/inventory"
          accent={lowStock.length > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Finished goods available"
          value={finishedGoods.length}
          icon={PackageCheck}
          href="/inventory"
          accent="success"
        />
        <StatCard
          label="Open orders"
          value={orders.length}
          icon={ShoppingCart}
          href="/orders"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Active batches</CardTitle>
          </CardHeader>
          <CardContent>
            {activeBatches.length === 0 ? (
              <Empty>No active batches.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Recipe / nickname</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Tank</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeBatches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium">
                        <Link href={`/batches/${b.id}`} className="hover:underline">
                          {b.code}
                        </Link>
                      </TableCell>
                      <TableCell>{batchSubtitle(b) ?? "—"}</TableCell>
                      <TableCell>
                        <BatchStatusBadge status={b.status} />
                      </TableCell>
                      <TableCell>{b.vessel || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card id="low-inventory">
          <CardHeader>
            <CardTitle>Low inventory</CardTitle>
          </CardHeader>
          <CardContent>
            {lowStock.length === 0 ? (
              <Empty>Everything is above its reorder threshold.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Available</TableHead>
                    <TableHead className="text-right">Reorder at</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lowStock.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">
                        <Link className="hover:underline" href={`/inventory?item=${encodeURIComponent(i.id)}`}>{i.name}</Link>
                      </TableCell>
                      <TableCell className="text-right">
                        {formatNumber(i.currentQuantity)} {i.unitOfMeasure}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {formatNumber(i.reorderThreshold)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Finished goods available</CardTitle>
          </CardHeader>
          <CardContent>
            {finishedGoods.length === 0 ? (
              <Empty>No finished goods in stock yet.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Units</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {finishedGoods.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.name}</TableCell>
                      <TableCell className="text-right">
                        {formatNumber(i.currentQuantity)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Open orders</CardTitle>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <Empty>No open orders.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Delivery</TableHead>
                    <TableHead>Stock</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="font-medium">
                        <Link href={`/orders/${o.id}`} className="hover:underline">
                          {o.orderNumber}
                        </Link>
                      </TableCell>
                      <TableCell>{o.customer.name}</TableCell>
                      <TableCell><OrderStatusBadge status={o.status} /></TableCell>
                      <TableCell>{o.requestedDeliveryDate ? dateKey(o.requestedDeliveryDate) : "—"}</TableCell>
                      <TableCell>
                        {o.shortUnits > 0 ? (
                          <Badge variant="warning">{o.shortUnits} units short</Badge>
                        ) : o.status === "CONFIRMED" ? "Stock available" : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card id="tanks" className="mt-6">
        <CardHeader>
          <CardTitle>Tanks</CardTitle>
        </CardHeader>
        <CardContent>
          {tanks.length === 0 ? <Empty>No tanks registered.</Empty> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tank</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Active batch</TableHead>
                  <TableHead>Cleaning</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tanks.map((tank) => {
                  const occupants = tankOccupants.get(tank.code) ?? [];
                  return (
                    <TableRow key={tank.code}>
                      <TableCell className="font-medium">{tank.name} ({tank.code})</TableCell>
                      <TableCell>
                        {!tank.inService ? <Badge variant="warning">Out of service</Badge> : tank.cleaningDueAt && !tank.paaCompletedAt ? <Badge variant="warning">Needs cleaning</Badge> : occupants.length > 0 ? "Occupied" : "No active batch"}
                      </TableCell>
                      <TableCell>
                        {occupants.map((batch) => (
                          <div key={batch.id}>
                            <Link className="hover:underline" href={`/batches/${batch.id}`}>{batch.code}</Link>
                            {batch.brewDate && <span className="text-muted-foreground"> · brewed {dateKey(batch.brewDate)}</span>}
                          </div>
                        ))}
                        {occupants.length === 0 && "—"}
                      </TableCell>
                      <TableCell>
                        {tank.cleaningDueAt ? <TankCleaning code={tank.code} cycle={tank.cleaningDueAt.toISOString()} causticDone={!!tank.causticCompletedAt} paaDone={!!tank.paaCompletedAt} /> : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent stock movements</CardTitle>
        </CardHeader>
        <CardContent>
          {recentMovements.length === 0 ? (
            <Empty>No stock movements recorded yet.</Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentMovements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDateTime(m.createdAt)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {m.inventoryItem.name}
                    </TableCell>
                    <TableCell>
                      <MovementTypeBadge type={m.type} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant={m.quantity >= 0 ? "success" : "warning"}>
                        {m.quantity >= 0 ? "+" : ""}
                        {formatNumber(m.quantity)}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[240px] truncate text-muted-foreground">
                      {m.notes ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
  );
}

type WorkItem = {
  kind: string;
  date: string;
  name: string;
  href: string;
  action: string;
  issue?: string;
};

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function WorkQueue({ title, items, today, empty }: { title: string; items: WorkItem[]; today: string; empty: string }) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        {items.length === 0 ? <Empty>{empty}</Empty> : (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={`${item.kind}-${item.href}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="text-sm font-medium">{item.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{item.kind} · {item.date}</span>
                    {item.date < today && <Badge variant="warning">Overdue</Badge>}
                    {item.issue && <Badge variant="warning">{item.issue}</Badge>}
                  </div>
                </div>
                <Link className="text-sm font-medium underline underline-offset-4" href={item.href}>{item.action}</Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
