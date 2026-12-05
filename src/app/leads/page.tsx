import Link from "next/link";
import type { LeadStage } from "@prisma/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireWebUser } from "@/lib/auth";
import { canEditLeads, leadDate, leadStages } from "@/lib/leads";
import { prisma } from "@/lib/db";

export default async function LeadsPage({ searchParams }: {
  searchParams: Promise<{ view?: string; q?: string; owner?: string }>;
}) {
  const { companyId, role, id } = await requireWebUser();
  const { view, q, owner } = await searchParams;
  const pipeline = view === "pipeline";
  const search = typeof q === "string" ? q.trim() : "";
  const ownership = owner === "mine" ? { ownerId: id } : owner === "unassigned" ? { ownerId: null } : {};
  const leads = await prisma.lead.findMany({
    where: {
      companyId,
      ...ownership,
      ...(pipeline ? {} : { stage: { notIn: ["WON", "CLOSED"] } }),
      ...(search ? { OR: [
        { name: { contains: search, mode: "insensitive" } },
        { contactName: { contains: search, mode: "insensitive" } },
      ] } : {}),
    },
    orderBy: [{ nextDueDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    include: { owner: { select: { name: true } } },
  });
  const today = leadDate(new Date());
  const groups = pipeline ? Object.entries(leadStages).map(([value, title]) => ({
    title, leads: leads.filter((lead) => lead.stage === value as LeadStage),
  })) : [
    { title: "Overdue", leads: leads.filter((lead) => lead.nextDueDate && leadDate(lead.nextDueDate) < today) },
    { title: "Due today", leads: leads.filter((lead) => lead.nextDueDate && leadDate(lead.nextDueDate) === today) },
    { title: "Needs a next step", leads: leads.filter((lead) => !lead.nextDueDate) },
    { title: "Upcoming", leads: leads.filter((lead) => lead.nextDueDate && leadDate(lead.nextDueDate) > today) },
  ];
  function viewHref(next: string) {
    const params = new URLSearchParams({ view: next });
    if (search) params.set("q", search);
    if (typeof owner === "string") params.set("owner", owner);
    return `/leads?${params}`;
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Leads" action={canEditLeads(role) && <Button asChild><Link href="/leads/new">New lead</Link></Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant={pipeline ? "outline" : "default"}><Link href={viewHref("follow-up")} aria-current={pipeline ? undefined : "page"}>Follow-ups</Link></Button>
        <Button asChild variant={pipeline ? "default" : "outline"}><Link href={viewHref("pipeline")} aria-current={pipeline ? "page" : undefined}>Pipeline</Link></Button>
        <form className="flex flex-wrap gap-2">
          {pipeline && <input type="hidden" name="view" value="pipeline" />}
          <Input name="q" defaultValue={search} placeholder="Search venues or contacts" aria-label="Search venues or contacts" className="w-56" />
          <select name="owner" defaultValue={typeof owner === "string" ? owner : ""} aria-label="Lead owner" className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="">All owners</option><option value="mine">My leads</option><option value="unassigned">Unassigned</option>
          </select>
          <Button variant="outline" type="submit">Filter</Button>
        </form>
      </div>
      <div className={pipeline ? "grid gap-4 md:grid-cols-2 xl:grid-cols-3" : "grid gap-4 lg:grid-cols-2"}>
        {groups.map((group) => (
          <Card key={group.title}>
            <CardHeader><CardTitle>{group.title} <span className="ml-1 font-normal text-muted-foreground">{group.leads.length}</span></CardTitle></CardHeader>
            <CardContent>
              {group.leads.length === 0 ? <p className="text-sm text-muted-foreground">No leads.</p> : (
                <ul className="divide-y">
                  {group.leads.map((lead) => (
                    <li key={lead.id} className="space-y-1 py-3 first:pt-0 last:pb-0 text-sm">
                      <div className="flex flex-wrap justify-between gap-2">
                        <Link className="font-medium underline underline-offset-4" href={`/leads/${lead.id}`}>{lead.name}</Link>
                        {!pipeline && <Badge variant="secondary">{leadStages[lead.stage]}</Badge>}
                      </div>
                      {lead.nextAction && lead.nextDueDate && <p>{lead.nextAction} · {leadDate(lead.nextDueDate)}</p>}
                      <p className="text-muted-foreground">{[lead.owner?.name ?? "Unassigned", lead.preferredContactTime].filter(Boolean).join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
