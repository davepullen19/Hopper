import Link from "next/link";
import { registerContainer } from "@/app/actions/containers";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { humanize } from "@/lib/utils";
import { ContainerForm } from "./container-form";

export default async function ContainersPage() {
  const { companyId, role } = await requireWebUser();
  const containers = await prisma.container.findMany({
    where: { companyId },
    orderBy: { code: "asc" },
    include: {
      lot: { include: { inventoryItem: true } },
      events: {
        where: { type: "DISPATCHED" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        include: { dispatch: { include: { order: { include: { customer: true } } } } },
      },
    },
  });

  return (
    <>
      <PageHeader title="Containers" description="Track individual casks and kegs from filling to return." />
      <div className="space-y-4">
        {role !== "VIEWER" && role !== "SALES" && (
          <Card>
            <CardHeader><CardTitle>Register container</CardTitle></CardHeader>
            <CardContent>
              <ContainerForm action={registerContainer} label="Register">
                <label className="space-y-1 text-sm font-medium">
                  <span>Container code</span>
                  <Input name="code" placeholder="CASK-001" required maxLength={40} />
                </label>
                <label className="space-y-1 text-sm font-medium">
                  <span>Type</span>
                  <select name="packageType" className="block h-9 rounded-md border bg-background px-3">
                    <option value="CASK">Cask</option>
                    <option value="KEG">Keg</option>
                  </select>
                </label>
              </ContainerForm>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader><CardTitle>Fleet</CardTitle></CardHeader>
          <CardContent>
            {containers.length === 0 ? <p className="text-sm text-muted-foreground">No containers registered.</p> : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Code</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead>
                  <TableHead>Product</TableHead><TableHead>Location</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {containers.map((container) => (
                    <TableRow key={container.id}>
                      <TableCell><Link className="font-medium underline" href={`/containers/${container.id}`}>{container.code}</Link></TableCell>
                      <TableCell>{humanize(container.packageType)}</TableCell>
                      <TableCell><Badge variant="secondary">{humanize(container.status)}</Badge></TableCell>
                      <TableCell>{container.lot?.inventoryItem.name ?? "—"}</TableCell>
                      <TableCell>{container.status === "IN_TRADE" ? container.events[0]?.dispatch?.order.customer.name ?? "In trade" : "Brewery"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
