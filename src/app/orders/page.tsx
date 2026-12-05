import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { OrdersClient } from "./orders-client";

export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ newFor?: string }> }) {
  const { companyId } = await requireWebUser();
  const { newFor } = await searchParams;
  const [orders, customers, products] = await Promise.all([
    prisma.order.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        requestedDeliveryDate: true,
        customer: { select: { name: true } },
        lineItems: {
          select: {
            productId: true,
            quantity: true,
            allocatedQuantity: true,
            product: { select: { inventoryItem: { select: { currentQuantity: true } } } },
          },
        },
      },
    }),
    prisma.customer.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.product.findMany({
      where: { companyId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unitSize: true, inventoryItem: { select: { currentQuantity: true } } },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title="Orders"
      />
      <OrdersClient
        key={customers.find((customer) => customer.id === newFor)?.id ?? "orders"}
        newForCustomerId={customers.find((customer) => customer.id === newFor)?.id}
        orders={orders}
        customers={customers}
        products={products.map(({ inventoryItem, ...product }) => ({
          ...product,
          available: inventoryItem?.currentQuantity ?? 0,
        }))}
      />
    </div>
  );
}
