import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { findLot, recordDispatchInTransaction, TraceabilityError } from "@/lib/traceability";

type ContainerChange =
  | { type: "FILLED"; lotId: string }
  | { type: "DISPATCHED"; orderId: string }
  | { type: "RETURNED" };

export function changeContainer(companyId: string, id: string, lastEventId: string | null, change: ContainerChange) {
  return prisma.$transaction(async (tx) => {
    const container = await tx.container.findUniqueOrThrow({
      where: { companyId, id },
      include: { events: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 } },
    });
    if ((container.events[0]?.id ?? null) !== lastEventId) {
      throw new TraceabilityError(409, "container_changed", "This container changed. Refresh and try again.");
    }

    if (change.type === "FILLED") {
      if (container.status !== "EMPTY") throw new TraceabilityError(409, "container_unavailable", "Only an empty container can be filled.");
      const lot = await findLot(tx, companyId, change.lotId);
      if (container.packageType !== lot.product.packageType) {
        throw new TraceabilityError(409, "container_unavailable", "Choose a lot packaged in this container type.");
      }
      const [filled, dispatched] = await Promise.all([
        tx.container.count({ where: { companyId, lotId: lot.id, status: "FILLED" } }),
        tx.dispatchLot.aggregate({
          where: { companyId, lotId: lot.id, order: { status: { not: "CANCELLED" } } },
          _sum: { quantity: true },
        }),
      ]);
      if (filled + (dispatched._sum.quantity ?? 0) + 1 > lot.quantity) {
        throw new TraceabilityError(409, "container_unavailable", "Every unit in this packaging lot is already assigned or dispatched.");
      }
      await tx.container.update({ where: { id }, data: { status: "FILLED", lotId: lot.id } });
      await tx.containerEvent.create({ data: { containerId: id, type: change.type, lotId: lot.id } });
      return;
    }

    if (!container.lotId) throw new TraceabilityError(409, "container_unavailable", "This container has no packaging lot.");
    if (change.type === "DISPATCHED") {
      if (container.status !== "FILLED") throw new TraceabilityError(409, "container_unavailable", "Only a filled container can be dispatched.");
      const dispatch = await recordDispatchInTransaction(tx, companyId, {
        id: randomUUID(), orderId: change.orderId, lotId: container.lotId, quantity: 1,
      }, true);
      await tx.container.update({ where: { id }, data: { status: "IN_TRADE" } });
      await tx.containerEvent.create({
        data: { containerId: id, type: change.type, lotId: container.lotId, dispatchId: dispatch.id },
      });
      return;
    }

    if (container.status !== "IN_TRADE") throw new TraceabilityError(409, "container_unavailable", "Only a container in trade can be returned.");
    await tx.container.update({ where: { id }, data: { status: "EMPTY", lotId: null } });
    await tx.containerEvent.create({ data: { containerId: id, type: change.type, lotId: container.lotId } });
  }, { isolationLevel: "Serializable" });
}
