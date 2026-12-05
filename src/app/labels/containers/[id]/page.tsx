import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { QrLabel } from "@/components/qr-label";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { humanize } from "@/lib/utils";

export default async function ContainerLabel({ params }: { params: Promise<{ id: string }> }) {
  const { companyId } = await requireWebUser();
  const { id } = await params;
  const container = await prisma.container.findUnique({ where: { id, companyId } });
  if (!container) notFound();

  const requestHeaders = await headers();
  const host = requestHeaders.get("host");
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
  const protocol = forwardedProtocol === "http" || (!forwardedProtocol && process.env.NODE_ENV === "development") ? "http" : "https";
  if (!host) notFound();
  const url = new URL(`/containers/${id}`, `${protocol}://${host}`);
  return (
    <div className="space-y-4">
      <div className="space-y-4 print:hidden">
        <Link className="text-sm underline" href={`/containers/${id}`}>Back to {container.code}</Link>
        <h1 className="text-2xl font-semibold">Container QR label</h1>
        <p className="text-sm text-muted-foreground">Use your browser’s Print command. Print from a Hopper address your phone can reach.</p>
      </div>
      <QrLabel title={`${container.code} · ${humanize(container.packageType)}`} payload={url.href} />
    </div>
  );
}
