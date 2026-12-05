import Link from "next/link";
import { redirect } from "next/navigation";
import { saveLead } from "@/app/actions/leads";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireWebUser } from "@/lib/auth";
import { canEditLeads } from "@/lib/leads";
import { prisma } from "@/lib/db";
import { LeadFields, LeadForm } from "../lead-form";

export default async function NewLead() {
  const { companyId, role } = await requireWebUser();
  if (!canEditLeads(role)) redirect("/leads");
  const owners = await prisma.user.findMany({
    where: { companyId, role: { in: ["OWNER", "ADMIN", "SALES"] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/leads" className="text-sm underline">Back to leads</Link>
      <PageHeader title="New lead" />
      <Card><CardContent className="pt-6">
        <LeadForm label="Create lead" action={saveLead.bind(null, null)}><LeadFields owners={owners} /></LeadForm>
      </CardContent></Card>
    </div>
  );
}
