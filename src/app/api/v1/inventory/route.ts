import { InventoryType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { mobileError, mobileList, mobilePagination, mobileRoute } from "@/lib/mobile-api";

const query = mobilePagination.extend({
  q: z.string().trim().max(100).optional(),
  type: z.nativeEnum(InventoryType).optional(),
  low: z.literal("1").optional(),
});

export const GET = mobileRoute(async (request, user) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return mobileError(400, "invalid_query", "Invalid inventory filters or pagination.");
  }

  const { q, type, low, limit, offset } = parsed.data;
  const items = await prisma.inventoryItem.findMany({
    where: {
      companyId: user.companyId,
      type,
      name: q ? { contains: q, mode: "insensitive" } : undefined,
      ...(low && {
        reorderThreshold: { gt: 0 },
        currentQuantity: { lte: prisma.inventoryItem.fields.reorderThreshold },
      }),
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: offset,
    take: limit + 1,
    select: {
      id: true,
      name: true,
      type: true,
      category: true,
      unitOfMeasure: true,
      currentQuantity: true,
      reorderThreshold: true,
      updatedAt: true,
    },
  });
  return mobileList(items, limit, offset);
});
