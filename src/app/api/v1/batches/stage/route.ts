import { getBrewDate, getTankTiming, tankTimingEvents } from "@/lib/batch-timing";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { BatchIngredientsBlocked, getBatchIngredientState, recordBatchIngredients } from "@/lib/batch-ingredients";
import { prisma } from "@/lib/db";
import { ADVANCEABLE_BATCH_STAGES, BatchStageBlocked, BatchStageConflict, advanceBatchStage, updateBatchNickname } from "@/lib/batches";
import { batchNicknameSchema } from "@/lib/validations";
import { mobileError, mobileJson, mobileRoute } from "@/lib/mobile-api";

const batchIdSchema = z.string().trim().min(1);
const actionSchema = z.union([
  z.object({ batchId: batchIdSchema, nickname: batchNicknameSchema }),
  z.object({ batchId: batchIdSchema, from: z.enum(ADVANCEABLE_BATCH_STAGES) }),
  z.object({ batchId: batchIdSchema, action: z.literal("recordIngredients") }),
]);

const batchDetails = {
  id: true, code: true, name: true, recipe: { select: { name: true } }, status: true, vessel: true,
  plannedVolume: true, actualVolume: true, recipeId: true, emptiedAt: true, brewDate: true, events: tankTimingEvents,
} satisfies Prisma.BatchSelect;

async function batchResponse(companyId: string, id: string) {
  const batch = await prisma.batch.findUnique({ where: { id, companyId }, select: batchDetails });
  if (!batch) return mobileError(404, "batch_missing", "Batch not found.");
  const ingredientState = await getBatchIngredientState(companyId, batch);
  const { events, ...summary } = batch;
  return mobileJson({ ...summary, ingredientState, brewDate: getBrewDate(batch), tankTiming: getTankTiming({ ...summary, events }) });
}

export const GET = mobileRoute(async (request, user) => {
  const id = new URL(request.url).searchParams.get("batchId");
  return id ? batchResponse(user.companyId, id) : mobileError(400, "invalid_input", "Choose a batch.");
});

export const POST = mobileRoute(async (request, user) => {
  const input = actionSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return mobileError(400, "invalid_input", "Choose a valid batch action.");
  const { batchId } = input.data;

  try {
    if ("nickname" in input.data) {
      await updateBatchNickname(user.companyId, batchId, input.data.nickname, user);
    } else if ("from" in input.data) await advanceBatchStage(user.companyId, batchId, input.data.from, user);
    else await recordBatchIngredients(user.companyId, batchId, user);
  } catch (error) {
    if (error instanceof BatchStageConflict ||
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) {
      return mobileError(409, "stage_conflict", "The batch may have changed. Review its current stage before trying again.");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return mobileError(404, "batch_missing", "Batch not found.");
    }
    if (error instanceof BatchStageBlocked || error instanceof BatchIngredientsBlocked) {
      return mobileError(409, "stage_blocked", error.message);
    }
    throw error;
  }

  revalidatePath("/batches");
  revalidatePath("/batches/planned");
  if ("nickname" in input.data) revalidatePath("/batches/history");
  revalidatePath(`/batches/${batchId}`, "layout");
  revalidatePath("/settings/brewery");
  revalidatePath("/");
  if ("action" in input.data) {
    revalidatePath("/inventory");
    revalidatePath("/stock-movements");
  }
  return batchResponse(user.companyId, batchId);
}, ["OWNER", "ADMIN", "BREWER"]);
