import { z } from "zod";
import { mobileError, mobileJson, mobileRoute } from "@/lib/mobile-api";
import { lookUpDispatch, lotCode, recordDispatch, traceabilityError } from "@/lib/traceability";

const dispatchRoles = ["OWNER", "ADMIN", "BREWER", "SALES"] as const;

export const GET = mobileRoute(async (request, user) => {
  const lot = lotCode.safeParse(new URL(request.url).searchParams.get("lot"));
  if (!lot.success) return mobileError(400, "invalid_lot", "Enter a valid packaging lot code.");
  try {
    return mobileJson(await lookUpDispatch(user.companyId, lot.data));
  } catch (error) {
    return traceabilityError(error);
  }
}, dispatchRoles);

const dispatchInput = z.object({
  id: z.string().uuid(),
  orderId: z.string().cuid(),
  lotId: lotCode,
  quantity: z.number().int().min(1).max(2_147_483_647),
});

export const POST = mobileRoute(async (request, user) => {
  const input = dispatchInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return mobileError(400, "invalid_dispatch", "Choose an order and enter a positive whole quantity.");
  try {
    return mobileJson(await recordDispatch(user.companyId, input.data), 201);
  } catch (error) {
    return traceabilityError(error);
  }
}, dispatchRoles);
