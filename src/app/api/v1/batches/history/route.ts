import { z } from "zod";
import { listClosedBatches } from "@/lib/batch-history";
import { mobileError, mobileList, mobilePagination, mobileRoute } from "@/lib/mobile-api";

const query = mobilePagination.extend({ completed: z.literal("1").optional() });

export const GET = mobileRoute(async (request, user) => {
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!input.success) return mobileError(400, "invalid_query", "Invalid batch history filters.");

  const { limit, offset, completed } = input.data;
  const rows = await listClosedBatches(user.companyId, { limit: limit + 1, offset, completedOnly: completed === "1" });
  return mobileList(rows, limit, offset);
});
