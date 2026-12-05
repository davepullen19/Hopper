"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { ActionResult } from "@/lib/action-result";

const prefix = z.string().trim().toUpperCase().regex(
  /^(?:[A-Z0-9]+(?:-[A-Z0-9]+)*)?$/,
  "Use letters, digits, and hyphens between groups.",
).max(25, "Use up to 25 characters.").transform((value) => value || null);

const settingsSchema = z.object({ batchPrefix: prefix, tankPrefix: prefix });

export async function saveCodeSettings(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Only owners and admins can manage code prefixes." };
  const { companyId } = admin;
  const result = settingsSchema.safeParse(input);
  if (!result.success) return { ok: false, error: result.error.issues[0]?.message };
  await prisma.breweryCodeSettings.upsert({
    where: { companyId },
    create: { companyId, ...result.data },
    update: result.data,
  });
  revalidatePath("/settings");
  revalidatePath("/settings/brewery");
  return { ok: true };
}
