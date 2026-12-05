import { Prisma, type LeadStage } from "@prisma/client";
import { prisma } from "@/lib/db";

export const leadStages = {
  PROSPECT: "Prospect",
  CONTACTED: "Contacted",
  AWAITING_FIRST_ORDER: "Awaiting first order",
  WON: "Won",
  CLOSED: "Closed",
} satisfies Record<LeadStage, string>;

export const activityTypes = {
  VISIT: "Visit",
  CALL: "Call",
  EMAIL: "Email",
  SAMPLE: "Sample drop",
  NOTE: "Note",
} as const;

export function canEditLeads(role: string) {
  return role === "OWNER" || role === "ADMIN" || role === "SALES";
}

export function leadDate(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function customerMatches(lead: { name: string; email: string | null; organisationEmail: string | null }): Prisma.CustomerWhereInput[] {
  return [
    { name: { equals: lead.name, mode: "insensitive" } },
    ...[lead.email, lead.organisationEmail].flatMap((email) =>
      email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []
    ),
  ];
}

export class LeadError extends Error {}

export function convertLead(companyId: string, leadId: string, customerId?: string) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUniqueOrThrow({ where: { companyId, id: leadId } });
    if (lead.customerId) return lead.customerId;
    if (lead.stage === "CLOSED") throw new LeadError("Reopen this lead before converting it.");
    let customer;
    if (customerId) {
      customer = await tx.customer.findUniqueOrThrow({ where: { companyId, id: customerId } });
    } else {
      const match = await tx.customer.findFirst({ where: { companyId, OR: customerMatches(lead) } });
      if (match) throw new LeadError("A customer with this name or email exists. Choose that account to link it.");
      customer = await tx.customer.create({
        data: {
          companyId,
          name: lead.name,
          contactName: lead.contactName,
          email: lead.email ?? lead.organisationEmail,
          phone: lead.phone,
          address: lead.address,
        },
      });
    }
    await tx.lead.update({
      where: { companyId, id: leadId },
      data: { customerId: customer.id, stage: "WON", nextAction: null, nextDueDate: null },
    });
    return customer.id;
  }, { isolationLevel: "Serializable" });
}
