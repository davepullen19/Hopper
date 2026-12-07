"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin, requireWebUser } from "@/lib/auth";
import { allocateCode } from "@/lib/brewery-codes";
import { tankCode, tankDetails } from "@/lib/tanks";
import { toErrorMessage, type ActionResult } from "@/lib/action-result";

const tankCodeSchemaBlank = z.string().trim().length(0);

export async function saveTank(code: string | null, input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) {
    return { ok: false, error: "Only owners and admins can manage tanks." };
  }

  if (code !== null && !tankCode.safeParse(code).success) {
    return { ok: false, error: "Invalid tank code." };
  }
  const { companyId } = admin;
  try {
    if (code === null) {
      const parsed = tankDetails.extend({ code: tankCode.or(tankCodeSchemaBlank).optional() }).safeParse(input);
      if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid tank details." };
      const { code, ...details } = parsed.data;
      await prisma.$transaction(async (tx) => {
        await tx.tank.create({ data: { ...details, companyId, code: code || await allocateCode(tx, companyId, "tank") } });
      });
    } else {
      const parsed = tankDetails.safeParse(input);
      if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid tank details." };
      await prisma.tank.update({ where: { companyId_code: { companyId, code } }, data: parsed.data });
    }
    revalidatePath("/settings/brewery");
    revalidatePath("/labels/tanks");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error, "That tank code already exists.") };
  }
}

export async function completeTankCleaning(code: string, cycle: string, step: "caustic" | "paa"): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const dueAt = new Date(cycle);
  if (!tankCode.safeParse(code).success || !Number.isFinite(dueAt.getTime()) || !["caustic", "paa"].includes(step)) {
    return { ok: false, error: "Invalid cleaning step." };
  }
  try {
    const result = await prisma.tank.updateMany({
      where: {
        companyId, code, cleaningDueAt: dueAt,
        ...(step === "caustic" ? { causticCompletedAt: null } : { paaCompletedAt: null, causticCompletedAt: { not: null } }),
      },
      data: step === "caustic" ? { causticCompletedAt: new Date() } : { paaCompletedAt: new Date(), cleaningDueAt: null },
    });
    if (!result.count) return { ok: false, error: "This cleaning step is no longer available. Refresh the page." };
    revalidatePath("/");
    revalidatePath("/batches");
  revalidatePath("/batches/planned");
    revalidatePath("/batches/[id]", "layout");
    revalidatePath("/settings/brewery");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}
