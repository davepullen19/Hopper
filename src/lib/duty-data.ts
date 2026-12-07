import type { Prisma } from "@prisma/client";
import { dutyMonth, dutyReview, monthWindow } from "@/lib/duty-return";

import { annualBeerDuty, productionYear } from "@/lib/duty-spr";

export async function dutyDispatches(db: Prisma.TransactionClient, companyId: string, month: string) {
  const rows = await db.dispatchLot.findMany({
    where: { companyId, createdAt: monthWindow(month), order: { status: { not: "CANCELLED" } } },
    include: {
      order: { select: { orderNumber: true, customer: { select: { name: true } } } },
      lot: { select: { createdAt: true, dutyInputs: true, batch: { select: { id: true, code: true } },
        inventoryItem: { select: { product: { select: { name: true, packageType: true } } } } } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const monthRows = rows.filter(row => dutyMonth(row.createdAt) === month).map(row => ({
    ...row, review: dutyReview.safeParse(row.dutyReview).data ?? null,
  }));
  const years = [...new Set(monthRows.flatMap(({ review }) => review?.producedOn && review.reliefMethod === "ANNUAL"
    ? [productionYear(review.producedOn.slice(0, 7))] : []))];
  const profiles = years.length ? await db.dutyProductionYear.findMany({ where: { companyId, year: { in: years } } }) : [];
  const byYear = new Map(profiles.map(profile => [profile.year, profile]));
  return monthRows.map(row => {
    const { review } = row;
    if (review && !review.reliefMethod && review.effectiveAbv > 1.2 && review.effectiveAbv < 8.5
        && ["STANDARD", "DRAUGHT"].includes(review.treatment)) {
      return { ...row, calculationIssue: "Confirm the production date and Small Producer Relief treatment." };
    }
    if (!review?.producedOn || review.reliefMethod !== "ANNUAL" || !["STANDARD", "DRAUGHT"].includes(review.treatment)) {
      return { ...row, calculationIssue: null };
    }
    const year = productionYear(review.producedOn.slice(0, 7));
    try {
      const rate = annualBeerDuty(month, review.effectiveAbv, review.treatment === "DRAUGHT", byYear.get(year));
      const { sprRate: _previousRate, ...reviewInputs } = review;
      return { ...row, review: { ...reviewInputs, ...rate }, calculationIssue: null };
    } catch (cause) {
      return { ...row, calculationIssue: cause instanceof Error ? cause.message : "Check the annual duty settings." };
    }
  });
}

export async function ordersWithoutFullDispatch(db: Prisma.TransactionClient, companyId: string, month: string) {
  const orders = await db.order.findMany({
    where: { companyId, status: "FULFILLED", updatedAt: monthWindow(month) },
    select: {
      id: true, orderNumber: true, updatedAt: true,
      lineItems: { select: { productId: true, quantity: true } },
      dispatchLots: { select: { quantity: true, lot: { select: { inventoryItem: { select: { productId: true } } } } } },
    },
  });
  return orders.filter(order => {
    if (dutyMonth(order.updatedAt) !== month) return false;
    const quantities = new Map<string, number>();
    for (const line of order.lineItems) quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
    for (const dispatch of order.dispatchLots) {
      const productId = dispatch.lot.inventoryItem.productId;
      if (productId) quantities.set(productId, (quantities.get(productId) ?? 0) - dispatch.quantity);
    }
    return [...quantities.values()].some(quantity => quantity > 0);
  }).map(({ id, orderNumber }) => ({ id, orderNumber }));
}
