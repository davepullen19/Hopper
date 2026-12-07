import { tankNeedsCleaning } from "@/lib/tanks";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, createPlannedBatch } from "@/lib/batches";
import type { NewBatchInput } from "@/lib/validations";
import { mobileError } from "@/lib/mobile-api";

export const lotCode = z.string().cuid();

export class TraceabilityError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function traceabilityError(error: unknown) {
  if (error instanceof TraceabilityError) {
    return mobileError(error.status, error.code, error.message);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
    return mobileError(409, "retry", "Another change was saved at the same time. Try again.");
  }
  throw error;
}

const batchSummary = {
  id: true,
  code: true,
  name: true, recipe: { select: { name: true } },
  status: true,
  vessel: true,
  plannedVolume: true,
  actualVolume: true,
  brewDate: true,
} satisfies Prisma.BatchSelect;

async function tankOccupant(db: Prisma.TransactionClient, companyId: string, vessel: string) {
  const batches = await db.batch.findMany({
    where: { companyId, vessel: { equals: vessel, mode: "insensitive" }, status: { in: ACTIVE_BATCH_STATUSES } },
    select: batchSummary,
    take: 2,
  });
  if (batches.length > 1) {
    throw new TraceabilityError(409, "tank_conflict", "Multiple active batches are assigned to this tank. Correct the assignments in Hopper first.");
  }
  return batches[0] ?? null;
}

export async function lookUpTank(companyId: string, vessel: string) {
  const [tank, batch] = await Promise.all([
    prisma.tank.findUnique({ where: { companyId_code: { companyId, code: vessel } } }),
    tankOccupant(prisma, companyId, vessel),
  ]);
  if (!tank) {
    throw new TraceabilityError(404, "tank_missing", "Register this tank code in Settings → Brewery setup first.");
  }
  const planned = batch || !tank.inService ? [] : await prisma.batch.findMany({
    where: { companyId, status: "PLANNED", OR: [{ vessel: null }, { vessel: "" }] },
    select: batchSummary,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  return { vessel, tank: { ...tank, cleaningDueAt: tankNeedsCleaning(tank) ? tank.cleaningDueAt : null }, batch, planned };
}

function markBatchStarted(tx: Prisma.TransactionClient, companyId: string, vessel: string, batch: { id: string; brewDate: Date | null }) {
  return tx.batch.update({
    where: { companyId, id: batch.id },
    data: {
      vessel,
      status: "BREWED",
      brewDate: batch.brewDate ?? new Date(),
      events: {
        create: {
          companyId,
          type: "BREWED",
          notes: "Batch started from tank QR",
          metadata: { from: "PLANNED", to: "BREWED", vessel },
        },
      },
    },
    select: batchSummary,
  });
}

export function startBatchInTank(companyId: string, vessel: string, input: string | Pick<NewBatchInput, "code" | "name" | "plannedVolume">, planOnly = false) {
  return prisma.$transaction(async (tx) => {
    const tank = await tx.tank.findUnique({ where: { companyId_code: { companyId, code: vessel } } });
    if (!tank) {
      throw new TraceabilityError(404, "tank_missing", "Register this tank code in Settings → Brewery setup first.");
    }

    const occupant = await tankOccupant(tx, companyId, vessel);
    const batchId = typeof input === "string" ? input : undefined;
    if (occupant && occupant.id === batchId && occupant.status === "BREWED") return occupant;
    if (!tank.inService) {
      throw new TraceabilityError(409, "tank_out_of_service", "This tank is out of service.");
    }
    if (tankNeedsCleaning(tank)) {
      throw new TraceabilityError(409, "tank_needs_cleaning", "Complete the tank cleaning before assigning or starting a batch.");
    }
    if (occupant && occupant.id !== batchId) {
      throw new TraceabilityError(409, "tank_occupied", "This tank already has an active batch.");
    }

    if (typeof input !== "string") {
      const batch = await createPlannedBatch(companyId, { ...input, vessel }, tx);
      if (planOnly) return tx.batch.findUniqueOrThrow({ where: { companyId, id: batch.id }, select: batchSummary });
      return markBatchStarted(tx, companyId, vessel, { id: batch.id, brewDate: null });
    }

    const batch = await tx.batch.findUnique({ where: { companyId, id: input } });
    if (!batch) throw new TraceabilityError(404, "batch_missing", "Batch not found.");
    if (batch.status !== "PLANNED" || (batch.vessel?.trim() && batch.vessel.toUpperCase() !== vessel)) {
      throw new TraceabilityError(409, "batch_unavailable", "Choose a planned batch available for this tank.");
    }
    return markBatchStarted(tx, companyId, vessel, batch);
  }, { isolationLevel: "Serializable" });
}

export const printablePackagingLotWhere = {
  type: "PRODUCE",
  batchId: { not: null },
  inventoryItem: { product: { packageType: { in: ["KEG", "CASK", "BOTTLE", "CAN"] } } },
} satisfies Prisma.StockMovementWhereInput;

export const packagingLotWhere = {
  type: "PRODUCE",
  batchId: { not: null },
  inventoryItem: { product: { packageType: { in: ["KEG", "CASK"] } } },
} satisfies Prisma.StockMovementWhereInput;

export async function findLot(db: Prisma.TransactionClient, companyId: string, id: string, allowSmallPack = false) {
  const lot = await db.stockMovement.findFirst({
    where: { companyId, id, ...(allowSmallPack ? printablePackagingLotWhere : packagingLotWhere) },
    select: {
      id: true,
      quantity: true,
      batch: { select: { code: true } },
      inventoryItem: { select: { product: { select: { id: true, name: true, packageType: true } } } },
    },
  });
  const product = lot?.inventoryItem.product;
  if (!lot?.batch || !product) {
    throw new TraceabilityError(404, "lot_missing", "Cask or keg packaging lot not found.");
  }
  return { id: lot.id, quantity: lot.quantity, batchCode: lot.batch.code, product };
}

export async function lookUpDispatch(companyId: string, lotId: string) {
  const lot = await findLot(prisma, companyId, lotId);
  const orders = await prisma.order.findMany({
    where: { companyId, status: "ALLOCATED", lineItems: { some: { productId: lot.product.id, allocatedQuantity: { gt: 0 } } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, orderNumber: true, customer: { select: { name: true } } },
  });
  return { lot, orders };
}

export function recordDispatch(companyId: string, input: DispatchInput) {
  return prisma.$transaction((tx) => recordDispatchInTransaction(tx, companyId, input), { isolationLevel: "Serializable" });
}

type DispatchInput = { id: string; orderId: string; lotId: string; quantity: number };

export async function recordDispatchInTransaction(
  tx: Prisma.TransactionClient,
  companyId: string,
  input: DispatchInput,
  trackedContainer = false,
) {
  const existing = await tx.dispatchLot.findUnique({ where: { companyId, id: input.id } });
  if (existing) {
    if (existing.orderId === input.orderId && existing.lotId === input.lotId && existing.quantity === input.quantity) {
      return existing;
    }
    throw new TraceabilityError(409, "dispatch_conflict", "This dispatch reference is already in use.");
  }

  const lot = await findLot(tx, companyId, input.lotId, !trackedContainer);
  const order = await tx.order.findUnique({
    where: { companyId, id: input.orderId },
    select: { status: true, lineItems: { where: { companyId, productId: lot.product.id } } },
  });
  if (order?.status !== "ALLOCATED" || order.lineItems.length === 0) {
    throw new TraceabilityError(409, "order_unavailable", "Choose an allocated order for this product.");
  }

  const [orderTotals, lotTotals, filledContainers] = await Promise.all([
    tx.dispatchLot.aggregate({
      where: { companyId, orderId: input.orderId, lot: { inventoryItem: { productId: lot.product.id } } },
      _sum: { quantity: true },
    }),
    tx.dispatchLot.aggregate({
      where: { companyId, lotId: lot.id, order: { status: { not: "CANCELLED" } } },
      _sum: { quantity: true },
    }),
    tx.container.count({ where: { companyId, lotId: lot.id, status: "FILLED" } }),
  ]);
  const allocated = order.lineItems.reduce((total, line) => total + Math.min(line.quantity, line.allocatedQuantity), 0);
  const remainingOnOrder = allocated - (orderTotals._sum.quantity ?? 0);
  const remainingInLot = lot.quantity - (lotTotals._sum.quantity ?? 0) - filledContainers + (trackedContainer ? 1 : 0);
  if (input.quantity > Math.min(remainingOnOrder, remainingInLot)) {
    throw new TraceabilityError(409, "quantity_exceeded", "This quantity exceeds the remaining allocation or lot quantity.");
  }
  return tx.dispatchLot.create({ data: { ...input, companyId } });
}
