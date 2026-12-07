import { getBrewDate, getTankTiming, tankTimingEvents } from "@/lib/batch-timing";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES, createPlannedBatch } from "@/lib/batches";
import { newBatchSchema } from "@/lib/validations";
import { MissingCodeError, previewBatchCode } from "@/lib/brewery-codes";
import { mobileError, mobileJson, mobileList, mobilePagination, mobileRoute } from "@/lib/mobile-api";
import { getPackagingProgress, remainingBeer } from "@/lib/production";

export const GET = mobileRoute(async (request, user) => {
  const params = new URL(request.url).searchParams;
  if (params.get("previewCode") === "1") {
    return mobileJson({ code: await previewBatchCode(user.companyId) });
  }
  const packagingBatchId = params.get("packagingBatchId");
  if (packagingBatchId) {
    const batch = await prisma.batch.findUnique({
      where: { id: packagingBatchId, companyId: user.companyId },
      select: { actualVolume: true },
    });
    if (!batch) return mobileError(404, "batch_missing", "Batch not found.");
    const progress = await getPackagingProgress(prisma, user.companyId, packagingBatchId);
    return mobileJson({
      actualVolume: batch.actualVolume,
      packagedL: progress.volumeKnown ? progress.packagedL : null,
      remainingL: remainingBeer(batch.actualVolume, progress),
    });
  }
  const parsed = mobilePagination.safeParse(Object.fromEntries(params));
  if (!parsed.success) {
    return mobileError(400, "invalid_query", "Invalid batch pagination.");
  }

  const { limit, offset } = parsed.data;
  const view = params.get("view");
  const statuses = view === "planned" ? ["PLANNED" as const]
    : view === "active" ? ACTIVE_BATCH_STATUSES.filter((status) => status !== "PLANNED")
    : ACTIVE_BATCH_STATUSES;
  const items = await prisma.batch.findMany({
    where: { companyId: user.companyId, status: { in: statuses } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: offset,
    take: limit + 1,
    select: {
      id: true,
      code: true,
      name: true, recipe: { select: { name: true } },
      status: true,
      vessel: true,
      plannedVolume: true,
      actualVolume: true,
      brewDate: true,
      emptiedAt: true,
      events: tankTimingEvents,
      updatedAt: true,
      product: { select: { id: true, name: true } },
    },
  });
  return mobileList(items.map(({ events, ...batch }) => ({
    ...batch,
    brewDate: getBrewDate({ ...batch, events }),
    tankTiming: getTankTiming({ ...batch, events }),
  })), limit, offset);
});

const mobileBatchSchema = newBatchSchema.pick({
  code: true,
  name: true,
  plannedVolume: true,
  vessel: true,
  notes: true,
});

export const POST = mobileRoute(async (request, user) => {
  const input = mobileBatchSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return mobileError(400, "invalid_input", input.error.issues[0]?.message ?? "Invalid batch.");
  }

  try {
    return mobileJson(await createPlannedBatch(user.companyId, input.data, undefined, user), 201);
  } catch (error) {
    if (error instanceof MissingCodeError) return mobileError(400, "missing_code", error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return mobileError(409, "duplicate_batch_code", "A batch with this code already exists.");
    }
    throw error;
  }
}, ["OWNER", "ADMIN", "BREWER"]);
