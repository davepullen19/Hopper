"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dutyMonth } from "@/lib/duty-return";
import { hasAutomaticSprRates, productionYear, rateFields, verifiedRatesSchema } from "@/lib/duty-spr";
import { logUserActivity } from "@/lib/user-activity";

const volume = z.string().regex(/^\d{1,8}(\.\d{1,8})?$/).transform(value => new Prisma.Decimal(value));

export async function saveDutySettings(form: FormData) {
  const actor = await requireAdmin();
  if (!actor) throw new Error("Only owners and admins can edit duty settings.");
  const { companyId } = actor;
  const current = productionYear(dutyMonth(new Date()));
  const year = z.coerce.number().int().min(2023).max(current + 1).safeParse(form.get("year")).data ?? current;
  let error = "";
  try {
    await prisma.$transaction(async tx => {
      if (form.get("action") === "registration") {
        const value = (key: string) => String(form.get(key) ?? "").trim().slice(0, 100) || null;
        const appaId = value("appaId")?.toUpperCase() ?? null;
        if (appaId && !/^[A-Z]{5}\d{10}$/.test(appaId)) throw new Error("Enter an APPA ID with five letters and ten digits.");
        const data = { appaId, brewerAccount: value("brewerAccount"), dutyReference: value("dutyReference"), vatNumber: value("vatNumber") };
        await tx.dutyRegistration.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
        await logUserActivity(tx, actor, "Updated HMRC duty registration");
        return;
      }
      const previous = volume.safeParse(form.get("previousActualHl"));
      const estimate = volume.safeParse(form.get("currentEstimateHl"));
      if (!previous.success || !estimate.success) throw new Error("Enter both annual alcohol volumes in hectolitres.");
      const election = form.get("claimRelief");
      if (election !== "yes" && election !== "no") throw new Error("Confirm whether this producer qualifies for relief.");
      const claimRelief = election === "yes";
      if (claimRelief && (previous.data.gt(4500) || estimate.data.gt(4500) || (previous.data.isZero() && estimate.data.isZero()))) {
        throw new Error("Check eligibility and the production figures. Both must be at most 4,500 hL.");
      }
      const rates = verifiedRatesSchema.safeParse(Object.fromEntries(rateFields.flatMap(([key]) => {
        const raw = String(form.get(key) ?? "").trim();
        return raw ? [[key, Number(raw)]] : [];
      })));
      if (!rates.success) throw new Error("Enter valid verified rates in pounds per litre of pure alcohol.");
      const data = { previousActualHl: previous.data, currentEstimateHl: estimate.data, claimRelief,
        verifiedRates: hasAutomaticSprRates(year) ? Prisma.DbNull : rates.data, confirmedAt: new Date(), confirmedBy: actor.name };
      await tx.dutyProductionYear.upsert({
        where: { companyId_year: { companyId, year } }, create: { companyId, year, ...data }, update: data,
      });
      await logUserActivity(tx, actor, "Confirmed annual duty figures", String(year));
    });
  } catch (cause) {
    error = cause instanceof Prisma.PrismaClientKnownRequestError ? "The settings could not be saved." : cause instanceof Error ? cause.message : "Could not save settings.";
  }
  revalidatePath("/duty");
  revalidatePath("/duty/settings");
  redirect(`/duty/settings?year=${year}&${error ? "error=" + encodeURIComponent(error) : "saved=1"}`);
}
