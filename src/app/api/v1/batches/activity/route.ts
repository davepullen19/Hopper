import { prisma } from "@/lib/db";
import { mobileError, mobileList, mobilePagination, mobileRoute } from "@/lib/mobile-api";

export const GET = mobileRoute(async (request, user) => {
  const params = new URL(request.url).searchParams;
  const batchId = params.get("batchId");
  const pagination = mobilePagination.safeParse(Object.fromEntries(params));
  if (!batchId || !pagination.success) {
    return mobileError(400, "invalid_query", "Choose a batch and valid activity pagination.");
  }

  const { companyId } = user;
  const batch = await prisma.batch.findUnique({
    where: { id: batchId, companyId },
    select: { id: true },
  });
  if (!batch) return mobileError(404, "batch_missing", "Batch not found.");

  const { limit, offset } = pagination.data;
  const events = await prisma.batchEvent.findMany({
    where: { companyId, batchId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: limit + 1,
    select: { id: true, type: true, notes: true, createdAt: true },
  });
  return mobileList(events, limit, offset);
});
