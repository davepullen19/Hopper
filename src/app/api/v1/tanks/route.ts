import { Prisma } from "@prisma/client";
import { newBatchSchema } from "@/lib/validations";
import { MissingCodeError } from "@/lib/brewery-codes";
import { z } from "zod";
import { mobileError, mobileJson, mobileRoute } from "@/lib/mobile-api";
import { lookUpTank, startBatchInTank, traceabilityError } from "@/lib/traceability";
import { tankCode, tankNeedsCleaning } from "@/lib/tanks";
import { prisma } from "@/lib/db";
import { ACTIVE_BATCH_STATUSES } from "@/lib/batches";

export const GET = mobileRoute(async (request, user) => {
  const params = new URL(request.url).searchParams;
  if (params.get("directory") === "1") {
    const [tanks, batches] = await Promise.all([
      prisma.tank.findMany({
        where: { companyId: user.companyId },
        orderBy: { code: "asc" },
        select: { code: true, name: true, capacityL: true, inService: true, cleaningDueAt: true, causticCompletedAt: true, paaCompletedAt: true },
      }),
      prisma.batch.findMany({
        where: { companyId: user.companyId, vessel: { not: null }, status: { in: ACTIVE_BATCH_STATUSES } },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, recipe: { select: { name: true } }, status: true, vessel: true, plannedVolume: true, actualVolume: true },
      }),
    ]);
    const assignments = new Map<string, typeof batches>();
    for (const batch of batches) {
      const code = batch.vessel?.trim().toUpperCase();
      if (!code) continue;
      const occupants = assignments.get(code) ?? [];
      occupants.push(batch);
      assignments.set(code, occupants);
    }
    return mobileJson({ items: tanks.map((tank) => ({ ...tank, cleaningDueAt: tankNeedsCleaning(tank) ? tank.cleaningDueAt : null, batches: assignments.get(tank.code) ?? [] })) });
  }
  const label = params.get("code");
  const parts = label?.split(":") ?? [];
  if (parts.length === 2 && parts[0] !== user.companyId) {
    return mobileError(404, "tank_missing", "This tank label belongs to another brewery.");
  }
  if (parts.length === 1 && !user.company.legacyTankLabels) {
    return mobileError(400, "invalid_tank", "Scan or enter the full QR label from Brewery setup.");
  }
  const vessel = tankCode.safeParse(parts.length === 2 ? parts[1] : label);
  if (!vessel.success) return mobileError(400, "invalid_tank", "Enter a valid tank code.");
  try {
    return mobileJson(await lookUpTank(user.companyId, vessel.data));
  } catch (error) {
    return traceabilityError(error);
  }
});

const startInput = z.union([
  z.object({ vessel: tankCode, batchId: z.string().cuid() }).strict(),
  z.object({
    vessel: tankCode,
    planOnly: z.literal(true).optional(),
    newBatch: newBatchSchema.pick({ code: true, name: true, plannedVolume: true }),
  }).strict(),
]);

export const POST = mobileRoute(async (request, user) => {
  const input = startInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return mobileError(400, "invalid_batch", "Choose a tank and an existing batch, or enter a name and positive volume for a new batch.");
  const { data } = input;
  try {
    const batch = "newBatch" in data
      ? await startBatchInTank(user.companyId, data.vessel, data.newBatch, data.planOnly)
      : await startBatchInTank(user.companyId, data.vessel, data.batchId);
    return mobileJson(batch);
  } catch (error) {
    if (error instanceof MissingCodeError) return mobileError(400, "missing_code", error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return mobileError(409, "duplicate_batch_code", "A batch with this code already exists.");
    }
    return traceabilityError(error);
  }
}, ["OWNER", "ADMIN", "BREWER"]);
