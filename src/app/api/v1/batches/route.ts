import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, createPlannedBatch } from "@/lib/batches";
import { batchSchema } from "@/lib/validations";
import { mobileError, mobileJson, mobileList, mobilePagination, mobileRoute } from "@/lib/mobile-api";

export const GET = mobileRoute(async (request) => {
  const parsed = mobilePagination.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return mobileError(400, "invalid_query", "Invalid batch pagination.");
  }

  const { limit, offset } = parsed.data;
  const items = await prisma.batch.findMany({
    where: { status: { in: ACTIVE_BATCH_STATUSES } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: offset,
    take: limit + 1,
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      vessel: true,
      plannedVolume: true,
      actualVolume: true,
      brewDate: true,
      updatedAt: true,
      product: { select: { id: true, name: true } },
    },
  });
  return mobileList(items, limit, offset);
});

const newBatchSchema = batchSchema.pick({
  code: true,
  name: true,
  plannedVolume: true,
  vessel: true,
  notes: true,
});

export const POST = mobileRoute(async (request) => {
  const input = newBatchSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return mobileError(400, "invalid_input", input.error.issues[0]?.message ?? "Invalid batch.");
  }

  try {
    return mobileJson(await createPlannedBatch(input.data), 201);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return mobileError(409, "duplicate_batch_code", "A batch with this code already exists.");
    }
    throw error;
  }
}, ["OWNER", "ADMIN", "BREWER"]);
