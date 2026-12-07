"use server";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdminRole, requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { beerRate, dutyDay, dutyMonth, dutyTotals, lotDutyInputs, monthField, reviewInput } from "@/lib/duty-return";
import { z } from "zod";
import { annualBeerDuty, productionYear } from "@/lib/duty-spr";
import { dutyDispatches, ordersWithoutFullDispatch } from "@/lib/duty-data";
import { recordDispatchInTransaction } from "@/lib/traceability";
import { logUserActivity } from "@/lib/user-activity";

export async function updateDuty(form: FormData) {
  const actor = await requireWebUser();
  if (!isAdminRole(actor.role)) throw new Error("Only owners and admins can review Alcohol Duty.");
  const { companyId } = actor;
  const parsedMonth = monthField.safeParse(form.get("month"));
  if (!parsedMonth.success) redirect("/duty?error=Choose+a+valid+month");
  const month = parsedMonth.data;
  let error = "";
  try {
    await prisma.$transaction(async tx => {
      const key = { companyId_month: { companyId, month } };
      const saved = await tx.dutyReturn.findUnique({ where: key });
      const action = form.get("action");
      if (action === "file" || action === "pay") {
        if (!saved) throw new Error("Freeze the reviewed figures first.");
        if (action === "pay" && !saved.filedAt) throw new Error("Record filing first.");
        const reference = String(form.get("reference") ?? "").trim().slice(0, 150);
        if (action === "file" && !reference) throw new Error("Enter the HMRC submission reference.");
        if (action === "file" ? saved.filedAt : saved.paidAt) return;
        await tx.dutyReturn.update({ where: key, data: action === "file"
          ? { filedAt: new Date(), filingReference: reference } : { paidAt: new Date() } });
        await logUserActivity(tx, actor, action === "file" ? "Recorded duty filing" : "Recorded duty payment", month);
        return;
      }
      if (action === "reopen") {
        if (!saved || saved.filedAt) throw new Error("Only a frozen, unfiled return can be reopened.");
        await tx.dutyReturn.delete({ where: key });
        await logUserActivity(tx, actor, "Reopened duty return", month);
        return;
      }
      if (saved) throw new Error("This return has been frozen.");
      if (action === "dispatch") {
        if (month !== dutyMonth(new Date())) throw new Error("Record a dispatch in the current month.");
        const quantity = Number(form.get("quantity"));
        if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("Enter a positive whole quantity.");
        const id = String(form.get("dispatchId") || randomUUID());
        if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Refresh the page and try the dispatch again.");
        await recordDispatchInTransaction(tx, companyId, {
          id, orderId: String(form.get("orderId")), lotId: String(form.get("lotId")), quantity,
        });
        await logUserActivity(tx, actor, "Recorded lot dispatch", id);
        return;
      }
      if (action === "freeze") {
        if (month >= dutyMonth(new Date())) throw new Error("Freeze the return after the month ends.");
        if (form.get("reconciled") !== "on") throw new Error("Confirm that you reconciled releases and adjustments against the brewery records.");
        const dispatches = await dutyDispatches(tx, companyId, month);
        const unmatchedOrders = await ordersWithoutFullDispatch(tx, companyId, month);
        const reconciliation = String(form.get("reconciliation") ?? "").trim().slice(0, 2000);
        if (unmatchedOrders.length && !reconciliation) throw new Error("Explain the orders with missing dispatch records before freezing.");

        const rows = dispatches.map(row => {
          if (row.calculationIssue) throw new Error(row.calculationIssue);
          if (!row.review) throw new Error("Review every dispatch before freezing the return.");
          return { id: row.id, date: row.createdAt.toISOString(), orderId: row.orderId, order: row.order.orderNumber,
            customer: row.order.customer.name, lotId: row.lotId, batch: row.lot.batch?.code ?? null,
            product: row.lot.inventoryItem.product?.name ?? null, quantity: row.quantity, review: row.review };
        });
        const registration = await tx.dutyRegistration.findUnique({ where: { companyId }, select: { appaId: true, brewerAccount: true, dutyReference: true, vatNumber: true } });
        await tx.dutyReturn.create({ data: { companyId, month, reviewedBy: actor.name, snapshot: { rows, totals: dutyTotals(rows), unmatchedOrders, reconciliation, registration } } });
        await logUserActivity(tx, actor, "Froze duty return", month);
        return;
      }
      if (action !== "review") throw new Error("Choose a duty action.");
      const parsed = reviewInput.safeParse({
        treatment: form.get("treatment"), abv: form.get("abv") || undefined, volumeL: form.get("volumeL"),
        capacityL: form.get("capacityL"), evidence: form.get("evidence"),
      });
      if (!parsed.success) throw new Error("Enter the duty ABV, volume and evidence reference.");
      const dispatch = await tx.dispatchLot.findUnique({
        where: { companyId, id: String(form.get("dispatchId")) },
        include: { order: true, lot: { include: { inventoryItem: { include: { product: true } } } } },
      });
      if (!dispatch || dispatch.order.status === "CANCELLED" || dutyMonth(dispatch.createdAt) !== month) throw new Error("Dispatch is unavailable for this month.");
      const input = parsed.data;
      const effectiveAbv = new Prisma.Decimal(input.abv).toDecimalPlaces(1, Prisma.Decimal.ROUND_DOWN).toNumber();
      const draught = input.treatment === "DRAUGHT";
      const packageType = lotDutyInputs.safeParse(dispatch.lot.dutyInputs).data?.packageType ?? dispatch.lot.inventoryItem.product?.packageType;
      if (draught && (input.capacityL < 20 || !["KEG", "CASK"].includes(packageType ?? ""))) throw new Error("Confirm an eligible draught container of at least 20 L.");
      const payable = input.treatment === "STANDARD" || draught;
      const reliefMethod = z.enum(["ANNUAL", "FULL"]).parse(form.get("reliefMethod"));
      const producedOn = z.string().date().safeParse(form.get("producedOn")).data;
      if (payable && reliefMethod === "ANNUAL" && (!producedOn || producedOn > dutyDay(dispatch.createdAt))) {
        throw new Error("Confirm the production date on or before dispatch.");
      }
      const year = producedOn ? productionYear(producedOn.slice(0, 7)) : null;
      const profile = payable && reliefMethod === "ANNUAL" && year !== null
        ? await tx.dutyProductionYear.findUnique({ where: { companyId_year: { companyId, year } } }) : null;
      const rate = !payable ? { taxCode: null, rate: 0 } : reliefMethod === "ANNUAL"
        ? annualBeerDuty(month, effectiveAbv, draught, profile ?? undefined)
        : beerRate(month, effectiveAbv, draught);
      await tx.dispatchLot.update({ where: { companyId, id: dispatch.id }, data: {
        dutyReview: { ...input, ...rate, ...(producedOn ? { producedOn } : {}), reliefMethod, effectiveAbv,
          reviewedBy: actor.name, reviewedAt: new Date().toISOString() },
      } });
      await logUserActivity(tx, actor, "Reviewed dispatch duty", dispatch.id);
    }, { isolationLevel: "Serializable" });
  } catch (cause) {
    error = cause instanceof Prisma.PrismaClientKnownRequestError
      ? "The change could not be saved. Refresh and try again."
      : cause instanceof Error ? cause.message : "Could not save the duty change.";
  }
  revalidatePath("/duty");
  redirect("/duty?month=" + month + (error ? "&error=" + encodeURIComponent(error) : ""));
}
