import { tankNeedsCleaning } from "@/lib/tanks";
import { TankCleaning } from "@/components/tank-cleaning";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { BatchStatusBadge } from "@/components/status-badge";
import { PageHeader } from "@/components/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireWebUser, isAdminRole } from "@/lib/auth";
import { batchLabel } from "@/lib/batch-label";
import { ACTIVE_BATCH_STATUSES } from "@/lib/batches";
import { prisma } from "@/lib/db";
import { getPackagingProgress, remainingBeer } from "@/lib/production";
import { formatNumber } from "@/lib/utils";
import { TankDialog } from "./tank-dialog";

export default async function BrewerySetupPage() {
  const { companyId, role } = await requireWebUser();
  const [tanks, batches] = await Promise.all([
    prisma.tank.findMany({ where: { companyId }, orderBy: { code: "asc" } }),
    prisma.batch.findMany({
      where: { companyId, status: { in: ACTIVE_BATCH_STATUSES }, vessel: { not: null } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, recipe: { select: { name: true } }, vessel: true, status: true, actualVolume: true },
    }),
  ]);
  const canEdit = isAdminRole(role);
  const tankCodes = new Set(tanks.map(({ code }) => code));
  const batchesByTank = new Map<string, typeof batches>();
  for (const batch of batches) {
    if (!batch.vessel) continue;
    const code = batch.vessel.trim().toUpperCase();
    if (!tankCodes.has(code)) continue;
    const occupants = batchesByTank.get(code) ?? [];
    occupants.push(batch);
    batchesByTank.set(code, occupants);
  }

  const remainingByBatch = new Map(await Promise.all(
    Array.from(batchesByTank.values()).flat()
      .filter((batch) => batch.status !== "PLANNED" && batch.actualVolume !== null)
      .map(async (batch) => [
        batch.id,
        remainingBeer(batch.actualVolume, await getPackagingProgress(prisma, companyId, batch.id)),
      ] as const),
  ));

  return (
    <div className="space-y-4">
      <Link className="text-sm underline" href="/settings">Back to settings</Link>
      <PageHeader title="Brewery setup" description="Register tanks and print their permanent QR labels."
        action={canEdit ? <TankDialog /> : undefined} />
      <section className="space-y-3" aria-labelledby="tank-heading">
        <h2 id="tank-heading" className="text-lg font-semibold">Tanks</h2>
        {tanks.length === 0 ? (
          <div className="rounded-lg border bg-card p-5 text-sm">
            <p className="font-medium">No tanks registered</p>
            <p className="mt-1 text-muted-foreground">Use the code printed on any existing tank label when adding that tank.</p>
          </div>
        ) : (
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Tank</TableHead>
                  <TableHead>Capacity</TableHead>
                  <TableHead>Service status</TableHead>
                  <TableHead>Current batch</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tanks.map((tank) => {
                  const occupants = batchesByTank.get(tank.code) ?? [];
                  return (
                    <TableRow key={tank.code} id={`tank-${tank.code}`} className="scroll-mt-20 target:bg-accent">
                      <TableCell className="whitespace-nowrap font-medium">{tank.code}</TableCell>
                      <TableCell>{tank.name}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatNumber(tank.capacityL)} L</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant={tank.inService ? "success" : "warning"}>
                            {tank.inService ? "In service" : "Out of service"}
                          </Badge>
                          {tankNeedsCleaning(tank) && <Badge variant="warning">Needs cleaning</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>
                        {occupants.length === 0 ? "Empty" : (
                          <div className="grid gap-1">
                            {occupants.length > 1 && <Badge variant="warning">Multiple assignments</Badge>}
                            {occupants.map((batch) => {
                              const remaining = remainingByBatch.get(batch.id);
                              return (
                                <div key={batch.id}>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <Link href={`/batches/${batch.id}`} className="underline">
                                      {batchLabel(batch)}
                                    </Link>
                                    <BatchStatusBadge status={batch.status} />
                                  </div>
                                  <p className="text-xs text-muted-foreground">
                                    {batch.status === "PLANNED" ? "Tank reserved for this batch"
                                      : remaining != null ? `${formatNumber(remaining)} L remaining to package`
                                      : batch.actualVolume === null ? "Actual yield needed to show litres remaining"
                                      : "Pack size volume needed to show litres remaining"}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3 whitespace-nowrap">
                          <Link className="underline" href={`/labels/tanks?code=${encodeURIComponent(tank.code)}`} prefetch={false}>
                            Print QR label
                          </Link>
                          {canEdit && <TankDialog tank={tank} />}
                          {tank.cleaningDueAt && <TankCleaning code={tank.code} cycle={tank.cleaningDueAt.toISOString()} causticDone={!!tank.causticCompletedAt} paaDone={!!tank.paaCompletedAt} />}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
