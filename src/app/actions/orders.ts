"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireWebUser } from "@/lib/auth";
import { logUserActivity } from "@/lib/user-activity";
import { prisma } from "@/lib/db";
import { orderSchema } from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import { recordMovement } from "@/lib/inventory";

function revalidateOrders(id?: string) {
  revalidatePath("/orders");
  if (id) revalidatePath(`/orders/${id}`);
  revalidatePath("/inventory");
  revalidatePath("/stock-movements");
  revalidatePath("/");
}

async function nextOrderNumber(tx: Prisma.TransactionClient, companyId: string) {
  const key = "order";
  for (;;) {
    const { lastNumber } = await tx.breweryCodeSequence.upsert({
      where: { companyId_key: { companyId, key } },
      create: { companyId, key, lastNumber: 1001 },
      update: { lastNumber: { increment: 1 } },
    });
    const orderNumber = `SO-${lastNumber}`;
    if (!(await tx.order.findUnique({ where: { companyId_orderNumber: { companyId, orderNumber } } }))) {
      return orderNumber;
    }
  }
}

async function validateOrderReferences(tx: Prisma.TransactionClient, companyId: string, customerId: string, productIds: string[]) {
  await tx.customer.findUniqueOrThrow({ where: { id: customerId, companyId } });
  const ids = [...new Set(productIds)];
  const count = await tx.product.count({ where: { companyId, id: { in: ids } } });
  if (count !== ids.length) throw new Error("Product not found.");
}

export async function createOrder(input: unknown): Promise<ActionResult<string>> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { customerId, requestedDeliveryDate, notes, lineItems } = parsed.data;
  try {
    const order = await prisma.$transaction(async (tx) => {
      await validateOrderReferences(tx, companyId, customerId, lineItems.map((line) => line.productId));
      const orderNumber = await nextOrderNumber(tx, companyId);
      const created = await tx.order.create({
        data: {
          companyId,
          orderNumber,
          customerId,
          requestedDeliveryDate: requestedDeliveryDate
            ? new Date(requestedDeliveryDate)
            : null,
          notes: notes ?? null,
          status: "DRAFT",
          lineItems: {
            create: lineItems.map((li) => ({
              companyId,
              productId: li.productId,
              quantity: li.quantity,
            })),
          },
        },
      });
      await logUserActivity(tx, actor, "Created order", created.orderNumber);
      return created;
    });
    revalidateOrders(order.id);
    return { ok: true, data: order.id };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function updateOrder(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { customerId, requestedDeliveryDate, notes, lineItems } = parsed.data;
  try {
    const existing = await prisma.order.findUniqueOrThrow({ where: { companyId, id } });
    if (existing.status !== "DRAFT")
      return {
        ok: false,
        error: "Only draft orders can be edited. Cancel it to make changes.",
      };
    await prisma.$transaction(async (tx) => {
      await validateOrderReferences(tx, companyId, customerId, lineItems.map((line) => line.productId));
      await tx.order.update({
        where: { companyId, id },
        data: {
          customerId,
          requestedDeliveryDate: requestedDeliveryDate
            ? new Date(requestedDeliveryDate)
            : null,
          notes: notes ?? null,
        },
      });
      await tx.orderLineItem.deleteMany({ where: { companyId, orderId: id } });
      await tx.orderLineItem.createMany({
        data: lineItems.map((li) => ({
          companyId,
          orderId: id,
          productId: li.productId,
          quantity: li.quantity,
        })),
      });
      await logUserActivity(tx, actor, "Edited order", existing.orderNumber);
    });
    revalidateOrders(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function deleteOrder(id: string): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  try {
    const order = await prisma.order.findUniqueOrThrow({
      where: { companyId, id },
      include: { lineItems: true },
    });
    if (order.lineItems.some((li) => li.allocatedQuantity > 0))
      return {
        ok: false,
        error: "Order has allocated stock. Cancel it first to return stock.",
      };
    await prisma.$transaction(async (tx) => {
      const removed = await tx.order.delete({ where: { companyId, id } });
      await logUserActivity(tx, actor, "Deleted order", removed.orderNumber);
    });
    revalidateOrders();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function confirmOrder(id: string): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.update({ where: { companyId, id }, data: { status: "CONFIRMED" } });
      await logUserActivity(tx, actor, "Confirmed order", order.orderNumber);
    });
    revalidateOrders(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

/**
 * Allocate available finished goods to the order's line items. Each allocation
 * removes stock via an ALLOCATE movement. Partial allocation is allowed when
 * stock is short; the order is marked ALLOCATED only when every line is filled.
 */
export async function allocateOrder(id: string): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { companyId, id },
        include: {
          lineItems: { include: { product: { include: { inventoryItem: true } } } },
        },
      });
      if (order.status === "CANCELLED" || order.status === "FULFILLED")
        throw new Error(`Cannot allocate a ${order.status.toLowerCase()} order.`);

      let allFilled = true;
      let anyAllocated = false;

      for (const li of order.lineItems) {
        const need = li.quantity - li.allocatedQuantity;
        if (need <= 0) continue;
        const fgItem = li.product.inventoryItem;
        const available = fgItem ? Math.floor(fgItem.currentQuantity) : 0;
        const toAllocate = Math.min(need, available);

        if (toAllocate > 0 && fgItem) {
          await recordMovement(tx, companyId, {
            inventoryItemId: fgItem.id,
            type: "ALLOCATE",
            quantity: toAllocate,
            notes: `Allocated to order ${order.orderNumber}`,
            orderId: id,
          });
          await tx.orderLineItem.update({
            where: { companyId, id: li.id },
            data: { allocatedQuantity: { increment: toAllocate } },
          });
          anyAllocated = true;
        }
        if (toAllocate < need) allFilled = false;
      }

      await tx.order.update({
        where: { companyId, id },
        data: { status: allFilled ? "ALLOCATED" : "CONFIRMED" },
      });

      if (anyAllocated) await logUserActivity(tx, actor, "Allocated order stock", order.orderNumber);
      return { allFilled, anyAllocated };
    });

    revalidateOrders(id);
    if (!result.anyAllocated)
      return { ok: false, error: "No finished-goods stock available to allocate." };
    if (!result.allFilled)
      return {
        ok: true,
        error: "Partially allocated — not enough finished goods for all lines.",
      };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

export async function fulfillOrder(id: string): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  try {
    const order = await prisma.order.findUniqueOrThrow({
      where: { companyId, id },
      include: { lineItems: true },
    });
    if (order.status === "CANCELLED")
      return { ok: false, error: "Cannot fulfill a cancelled order." };
    const fullyAllocated = order.lineItems.every(
      (li) => li.allocatedQuantity >= li.quantity
    );
    if (!fullyAllocated)
      return {
        ok: false,
        error: "Order is not fully allocated yet. Allocate stock first.",
      };
    await prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({ where: { companyId, id }, data: { status: "FULFILLED" } });
      await logUserActivity(tx, actor, "Fulfilled order", updated.orderNumber);
    });
    revalidateOrders(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

/** Cancel an order, returning any allocated finished goods to stock. */
export async function cancelOrder(id: string): Promise<ActionResult> {
  const actor = await requireWebUser();
  const { companyId } = actor;
  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { companyId, id },
        include: {
          lineItems: { include: { product: { include: { inventoryItem: true } } } },
        },
      });
      if (order.status === "CANCELLED") return;
      const trackedDispatch = await tx.dispatchLot.findFirst({
        where: { companyId, orderId: id, OR: [{ containerEvent: { isNot: null } }, { dutyReview: { not: Prisma.DbNull } }] },
        select: { id: true },
      });
      if (trackedDispatch) throw new Error("This order has a tracked container dispatch or reviewed duty entry and cannot be cancelled.");

      for (const li of order.lineItems) {
        if (li.allocatedQuantity > 0 && li.product.inventoryItem) {
          await recordMovement(tx, companyId, {
            inventoryItemId: li.product.inventoryItem.id,
            type: "RETURN",
            quantity: li.allocatedQuantity,
            notes: `Returned from cancelled order ${order.orderNumber}`,
            orderId: id,
          });
          await tx.orderLineItem.update({
            where: { companyId, id: li.id },
            data: { allocatedQuantity: 0 },
          });
        }
      }
      await tx.order.update({ where: { companyId, id }, data: { status: "CANCELLED" } });
      await logUserActivity(tx, actor, "Cancelled order", order.orderNumber);
    }, { isolationLevel: "Serializable" });
    revalidateOrders(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}
