import { requireWebUser } from "@/lib/auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { QrLabel } from "@/components/qr-label";
import { prisma } from "@/lib/db";
import { tankCode } from "@/lib/tanks";

export default async function TankLabels({ searchParams }: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { companyId } = await requireWebUser();
  const { code } = await searchParams;
  if (!code) redirect("/settings/brewery");
  const parsed = tankCode.safeParse(code);
  const tank = parsed.success ? await prisma.tank.findUnique({ where: { companyId_code: { companyId, code: parsed.data } } }) : null;
  return (
    <div className="space-y-4">
      <div className="space-y-4 print:hidden">
        <Link className="text-sm underline" href="/settings/brewery">Back to brewery setup</Link>
        <h1 className="text-2xl font-semibold">Tank QR label</h1>
        {tank
          ? <p className="text-sm text-muted-foreground">Use your browser’s Print command to print this label.</p>
          : <p role="alert">Register this tank in Brewery setup before printing its label.</p>}
      </div>
      {tank && <QrLabel title={`${tank.code} · ${tank.name}`} payload={`HOPPER:TANK:${companyId}:${tank.code}`} />}
    </div>
  );
}
