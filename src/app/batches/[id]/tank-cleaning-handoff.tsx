import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { tankNeedsCleaning } from "@/lib/tanks";
import { prisma } from "@/lib/db";

export async function TankCleaningHandoff({ companyId, batchId }: { companyId: string; batchId: string }) {
  const event = await prisma.batchEvent.findFirst({
    where: { companyId, batchId, type: "NOTE_ADDED", metadata: { path: ["action"], equals: "empty" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { metadata: true },
  });
  const metadata = event?.metadata;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) || typeof metadata.vessel !== "string") return null;

  const code = metadata.vessel.trim().toUpperCase();
  const tank = await prisma.tank.findUnique({
    where: { companyId_code: { companyId, code } },
    select: { cleaningDueAt: true, causticCompletedAt: true, paaCompletedAt: true },
  });

  const needsCleaning = tank && tankNeedsCleaning(tank);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{code} emptied</span>
        {needsCleaning && <Badge variant="warning">Needs cleaning</Badge>}
      </div>
      {tank && (
        <Link className="text-muted-foreground underline underline-offset-4" href={`/settings/brewery#tank-${encodeURIComponent(code)}`}>
          {needsCleaning ? "Open cleaning checklist" : "View tank"}
        </Link>
      )}
    </div>
  );
}
