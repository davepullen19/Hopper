import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BatchStatusBadge } from "@/components/status-badge";
import { batchSubtitle } from "@/lib/batch-label";
import { BatchNavigation } from "./batch-navigation";
import { getBatch } from "./get-batch";

export default async function BatchLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { batch } = await getBatch((await params).id);

  const subtitle = batchSubtitle(batch);

  return (
    <div className="space-y-5">
      <div>
        <Link href="/batches" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Batches
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{batch.code}</h1>
          <BatchStatusBadge status={batch.status} />
        </div>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <BatchNavigation batchId={batch.id} />
      {children}
    </div>
  );
}
