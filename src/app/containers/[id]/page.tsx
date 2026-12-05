import Link from "next/link";
import { notFound } from "next/navigation";
import { updateContainer } from "@/app/actions/containers";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { lookUpDispatch, packagingLotWhere } from "@/lib/traceability";
import { formatDateTime, humanize } from "@/lib/utils";
import { ContainerForm } from "../container-form";

export default async function ContainerPage({ params }: { params: Promise<{ id: string }> }) {
  const { companyId, role } = await requireWebUser();
  const { id } = await params;
  const container = await prisma.container.findUnique({
    where: { companyId, id },
    include: {
      lot: { include: { inventoryItem: true, batch: true } },
      events: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          lot: { include: { batch: true, inventoryItem: true } },
          dispatch: { include: { order: { include: { customer: true } } } },
        },
      },
    },
  });
  if (!container) notFound();

  const canFill = role !== "VIEWER" && role !== "SALES";
  const canDispatch = role !== "VIEWER";
  const [lots, dispatch] = await Promise.all([
    canFill && container.status === "EMPTY" ? prisma.stockMovement.findMany({
      where: {
        ...packagingLotWhere,
        companyId,
        inventoryItem: { product: { packageType: container.packageType } },
      },
      orderBy: { createdAt: "desc" },
      include: { inventoryItem: true, batch: true },
    }) : [],
    canDispatch && container.status === "FILLED" && container.lotId
      ? lookUpDispatch(companyId, container.lotId)
      : null,
  ]);
  const action = updateContainer.bind(null, id, container.events[0]?.id ?? null);
  const lastDispatch = container.events.find((event) => event.type === "DISPATCHED")?.dispatch;
  const customer = container.status === "IN_TRADE" ? lastDispatch?.order.customer.name : null;

  return (
    <div className="space-y-4">
      <Link href="/containers" className="text-sm underline">All containers</Link>
      <PageHeader
        title={container.code}
        description={[humanize(container.packageType), humanize(container.status), customer].filter(Boolean).join(" · ")}
        action={<Link className="text-sm font-medium underline" href={`/labels/containers/${id}`}>Print QR label</Link>}
      />
      {container.lot && <p className="text-sm">Current lot: <Link className="underline" href={`/labels/lots/${container.lot.id}`}>{container.lot.batch?.code} · {container.lot.inventoryItem.name}</Link></p>}

      {canFill && container.status === "EMPTY" && (
        <Card>
          <CardHeader><CardTitle>Record fill</CardTitle></CardHeader>
          <CardContent>
            {lots.length === 0 ? <p className="text-sm text-muted-foreground">Package a matching batch to create a lot.</p> : (
              <ContainerForm action={action} label="Record fill">
                <input type="hidden" name="type" value="FILLED" />
                <label className="space-y-1 text-sm font-medium">
                  <span>Packaging lot</span>
                  <select className="block h-9 max-w-full rounded-md border bg-background px-3" name="lotId" defaultValue="" required>
                    <option value="" disabled>Choose a lot</option>
                    {lots.map((lot) => (
                      <option value={lot.id} key={lot.id}>
                        {lot.batch?.code} · {lot.inventoryItem.name} · {formatDateTime(lot.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
              </ContainerForm>
            )}
          </CardContent>
        </Card>
      )}

      {dispatch && (
        <Card>
          <CardHeader><CardTitle>Dispatch</CardTitle></CardHeader>
          <CardContent>
            {dispatch.orders.length === 0 ? <p className="text-sm text-muted-foreground">Allocate an order for this product before dispatching.</p> : (
              <ContainerForm action={action} label="Dispatch container">
                <input type="hidden" name="type" value="DISPATCHED" />
                <label className="space-y-1 text-sm font-medium">
                  <span>Order</span>
                  <select className="block h-9 max-w-full rounded-md border bg-background px-3" name="orderId" defaultValue="" required>
                    <option value="" disabled>Choose an order</option>
                    {dispatch.orders.map((order) => (
                      <option value={order.id} key={order.id}>{order.orderNumber} · {order.customer.name}</option>
                    ))}
                  </select>
                </label>
              </ContainerForm>
            )}
          </CardContent>
        </Card>
      )}

      {canDispatch && container.status === "IN_TRADE" && (
        <ContainerForm action={action} label="Record empty return">
          <input type="hidden" name="type" value="RETURNED" />
        </ContainerForm>
      )}

      <Card>
        <CardHeader><CardTitle>History</CardTitle></CardHeader>
        <CardContent>
          {container.events.length === 0 ? <p className="text-sm text-muted-foreground">No activity recorded.</p> : (
            <ul className="divide-y text-sm">
              {container.events.map((event) => (
                <li className="py-3" key={event.id}>
                  <strong>{humanize(event.type)}</strong>
                  <span className="text-muted-foreground"> · {formatDateTime(event.createdAt)}</span>
                  <div>
                    <Link className="underline" href={`/labels/lots/${event.lotId}`}>{event.lot.batch?.code} · {event.lot.inventoryItem.name}</Link>
                    {event.dispatch && <> · <Link className="underline" href={`/orders/${event.dispatch.orderId}`}>{event.dispatch.order.orderNumber} · {event.dispatch.order.customer.name}</Link></>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
