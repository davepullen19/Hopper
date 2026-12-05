import Link from "next/link";
import { notFound } from "next/navigation";
import { changeLeadStage, convertLeadToCustomer, saveLead, saveLeadFollowUp } from "@/app/actions/leads";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { requireWebUser } from "@/lib/auth";
import { activityTypes, canEditLeads, customerMatches, leadDate, leadStages } from "@/lib/leads";
import { prisma } from "@/lib/db";
import { Field, FollowUpFields, LeadFields, LeadForm } from "../lead-form";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { companyId, role } = await requireWebUser();
  const { id } = await params;
  const lead = await prisma.lead.findUnique({
    where: { companyId, id },
    include: {
      owner: { select: { name: true } },
      customer: { select: { id: true, name: true } },
      activities: {
        orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
        include: { author: { select: { name: true } } },
      },
    },
  });
  if (!lead) notFound();
  const editable = canEditLeads(role);
  const open = lead.stage !== "WON" && lead.stage !== "CLOSED";
  const existingAction = lead.nextAction ?? "";
  const existingDate = lead.nextDueDate ? leadDate(lead.nextDueDate) : "";
  const [owners, customers, matches] = await Promise.all([
    editable ? prisma.user.findMany({
      where: { companyId, OR: [{ role: { in: ["OWNER", "ADMIN", "SALES"] } }, ...(lead.ownerId ? [{ id: lead.ownerId }] : [])] },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }) : [],
    editable && open ? prisma.customer.findMany({
      where: { companyId }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true },
    }) : [],
    editable && open ? prisma.customer.findMany({
      where: { companyId, OR: customerMatches(lead) }, select: { id: true },
    }) : [],
  ]);
  const matchIds = new Set(matches.map((match) => match.id));
  const sourceId = lead.sourceRef?.match(/^breww:(\d+)$/)?.[1];

  return (
    <div className="space-y-4">
      <Link href="/leads" className="text-sm underline">Back to leads</Link>
      <PageHeader
        title={lead.name}
        description={`${leadStages[lead.stage]} · ${lead.owner?.name ?? "Unassigned"}`}
        action={editable && lead.customer && <Button asChild><Link href={`/orders?newFor=${lead.customer.id}`}>New order for {lead.customer.name}</Link></Button>}
      />
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          {open && (
            <Card>
              <CardHeader><CardTitle>Next action</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm">{existingAction ? `${existingAction} · ${existingDate}` : "No follow-up scheduled."}</p>
                {editable && (
                  <LeadForm action={saveLeadFollowUp.bind(null, id, false)} label="Save follow-up" key={`follow-${existingAction}-${existingDate}`}>
                    <FollowUpFields existingAction={existingAction} existingDate={existingDate} allowSchedule forActivity={false} />
                  </LeadForm>
                )}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Activity</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {editable && (
                <LeadForm action={saveLeadFollowUp.bind(null, id, true)} label="Log activity" key={`activity-${lead.activities[0]?.id ?? ""}-${existingAction}-${existingDate}`}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Activity type">
                      <select name="type" className={selectClass}>
                        {Object.entries(activityTypes).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                      </select>
                    </Field>
                    <Field label="Date"><Input type="date" name="occurredOn" defaultValue={leadDate(new Date())} required /></Field>
                  </div>
                  <Field label="What happened?"><Textarea name="notes" required maxLength={10000} /></Field>
                  <FollowUpFields existingAction={existingAction} existingDate={existingDate} allowSchedule={open} forActivity />
                </LeadForm>
              )}
              {lead.activities.length === 0 ? <p className="text-sm text-muted-foreground">No activity logged.</p> : (
                <ul className="divide-y text-sm">
                  {lead.activities.map((activity) => (
                    <li key={activity.id} className="space-y-1 py-3">
                      <p className="font-medium">{activityTypes[activity.type]} · {leadDate(activity.occurredOn)}{activity.author ? ` · ${activity.author.name}` : ""}</p>
                      <p className="whitespace-pre-wrap text-muted-foreground">{activity.notes}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Contact details</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>{lead.contactName || "No contact named"}</p>
              {lead.email && <p><a className="underline" href={`mailto:${lead.email}`}>{lead.email}</a></p>}
              {lead.organisationEmail && <p><a className="underline" href={`mailto:${lead.organisationEmail}`}>{lead.organisationEmail}</a> · venue</p>}
              {lead.phone && <p><a className="underline" href={`tel:${lead.phone}`}>{lead.phone}</a></p>}
              {lead.address && <p>{lead.address}</p>}
              {lead.preferredContactTime && <p>Best time: {lead.preferredContactTime}</p>}
              {lead.notes && <p className="whitespace-pre-wrap border-t pt-2">{lead.notes}</p>}
              {sourceId && <p><a className="underline" href={`https://breww.com/sales/leads/${sourceId}/detail/`}>View original in Breww</a></p>}
              {editable && (
                <details className="mt-2 border-t pt-2">
                  <summary className="cursor-pointer font-medium">Edit contact and owner</summary>
                  <div className="pt-4">
                    <LeadForm action={saveLead.bind(null, id)} label="Save details" key={lead.updatedAt.toISOString()}>
                      <LeadFields lead={lead} owners={owners} />
                    </LeadForm>
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
          {editable && lead.stage !== "WON" && (
            <Card>
              <CardHeader><CardTitle>Stage</CardTitle></CardHeader>
              <CardContent>
                <LeadForm action={changeLeadStage.bind(null, id)} label="Update stage" key={lead.stage}>
                  <Field label="Pipeline stage">
                    <select name="stage" className={selectClass} defaultValue={lead.stage}>
                      {Object.entries(leadStages).filter(([value]) => value !== "WON").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </Field>
                </LeadForm>
              </CardContent>
            </Card>
          )}
          {editable && open && (
            <Card>
              <CardHeader><CardTitle>Convert to customer</CardTitle></CardHeader>
              <CardContent>
                <LeadForm action={convertLeadToCustomer.bind(null, id)} label="Continue to draft order">
                  {matches.length > 0 && <p className="text-sm text-muted-foreground">An account matches the venue name or email. Select the matching account to avoid a duplicate.</p>}
                  <Field label="Customer">
                    <select name="customerId" className={selectClass} defaultValue={matches.length === 1 ? matches[0].id : ""} required={matches.length > 0}>
                      <option value="" disabled={matches.length > 0}>{matches.length ? "Choose an existing account" : "Create a new customer"}</option>
                      {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.email ? ` · ${customer.email}` : ""}{matchIds.has(customer.id) ? " (match)" : ""}</option>)}
                    </select>
                  </Field>
                </LeadForm>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
