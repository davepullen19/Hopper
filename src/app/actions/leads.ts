"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWebUser } from "@/lib/auth";
import { canEditLeads, convertLead, LeadError } from "@/lib/leads";
import { prisma } from "@/lib/db";
import { customerSchema } from "@/lib/validations";

const leadSchema = customerSchema.extend({
  organisationEmail: customerSchema.shape.email,
  preferredContactTime: z.string().trim().optional(),
  ownerId: z.union([z.string().cuid(), z.literal("")]),
});

function leadError(error: unknown): string {
  if (error instanceof LeadError) return error.message;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return "The lead, owner, or customer could not be found.";
    if (error.code === "P2034") return "Another change was saved at the same time. Refresh and try again.";
  }
  throw error;
}

function refreshLead(id: string) {
  revalidatePath("/leads");
  revalidatePath(`/leads/${id}`);
}

export async function saveLead(id: string | null, _state: string, form: FormData): Promise<string> {
  const { companyId, role } = await requireWebUser();
  if (!canEditLeads(role)) return "You don’t have permission to edit leads.";
  const parsed = leadSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues[0].message;
  const { ownerId, name, contactName, email, organisationEmail, phone, address, preferredContactTime, notes } = parsed.data;
  const data = {
    name,
    contactName: contactName || null,
    email: email || null,
    organisationEmail: organisationEmail || null,
    phone: phone || null,
    address: address || null,
    preferredContactTime: preferredContactTime || null,
    notes: notes || null,
    ownerId: ownerId || null,
  };
  let savedId;
  try {
    if (ownerId) await prisma.user.findUniqueOrThrow({ where: { companyId, id: ownerId } });
    const lead = id
      ? await prisma.lead.update({ where: { companyId, id }, data })
      : await prisma.lead.create({ data: { ...data, companyId } });
    savedId = lead.id;
  } catch (error) {
    return leadError(error);
  }
  refreshLead(savedId);
  if (!id) redirect(`/leads/${savedId}`);
  return "";
}

export async function changeLeadStage(id: string, _state: string, form: FormData): Promise<string> {
  const { companyId, role } = await requireWebUser();
  if (!canEditLeads(role)) return "You don’t have permission to edit leads.";
  const stage = z.enum(["PROSPECT", "CONTACTED", "AWAITING_FIRST_ORDER", "CLOSED"]).safeParse(form.get("stage"));
  if (!stage.success) return "Choose a stage.";
  const result = await prisma.lead.updateMany({
    where: { companyId, id, customerId: null },
    data: {
      stage: stage.data,
      ...(stage.data === "CLOSED" ? { nextAction: null, nextDueDate: null } : {}),
    },
  });
  if (!result.count) return "This lead is unavailable or already converted.";
  refreshLead(id);
  return "";
}

export async function saveLeadFollowUp(id: string, withActivity: boolean, _state: string, form: FormData): Promise<string> {
  const { companyId, id: authorId, role } = await requireWebUser();
  if (!canEditLeads(role)) return "You don’t have permission to edit leads.";
  const mode = z.enum(["keep", "schedule", "clear"]).safeParse(form.get("followUp"));
  if (!mode.success) return "Choose what to do with the follow-up.";
  const followUp = z.object({ nextAction: z.string().trim().min(1).max(280), nextDueDate: z.string().date() })
    .safeParse(Object.fromEntries(form));
  if (mode.data === "schedule" && !followUp.success) return "Enter a next action and a valid due date.";
  const activity = z.object({
    type: z.enum(["VISIT", "CALL", "EMAIL", "SAMPLE", "NOTE"]),
    notes: z.string().trim().min(1).max(10000),
    occurredOn: z.string().date(),
  }).safeParse(Object.fromEntries(form));
  if (withActivity && !activity.success) return "Choose an activity, enter a date, and add a note.";

  try {
    await prisma.$transaction(async (tx) => {
      if (mode.data !== "keep") {
        const update = await tx.lead.updateMany({
          where: { id, companyId, stage: { notIn: ["WON", "CLOSED"] } },
          data: mode.data === "schedule" && followUp.success
            ? { nextAction: followUp.data.nextAction, nextDueDate: new Date(followUp.data.nextDueDate) }
            : { nextAction: null, nextDueDate: null },
        });
        if (!update.count) throw new LeadError("Only open leads can have a follow-up.");
      } else {
        await tx.lead.findUniqueOrThrow({ where: { companyId, id }, select: { id: true } });
      }
      if (withActivity && activity.success) {
        await tx.leadActivity.create({
          data: { ...activity.data, leadId: id, authorId, occurredOn: new Date(activity.data.occurredOn) },
        });
      }
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    return leadError(error);
  }
  refreshLead(id);
  return "";
}

export async function convertLeadToCustomer(id: string, _state: string, form: FormData): Promise<string> {
  const { companyId, role } = await requireWebUser();
  if (!canEditLeads(role)) return "You don’t have permission to convert leads.";
  const selected = z.union([z.string().cuid(), z.literal("")]).safeParse(form.get("customerId"));
  if (!selected.success) return "Choose a customer or create a new one.";
  let customerId;
  try {
    customerId = await convertLead(companyId, id, selected.data || undefined);
  } catch (error) {
    return leadError(error);
  }
  refreshLead(id);
  revalidatePath("/customers");
  redirect(`/orders?newFor=${customerId}`);
}
