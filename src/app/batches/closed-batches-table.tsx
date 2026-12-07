import { batchLabel } from "@/lib/batch-label";
import Link from "next/link";
import type { ClosedBatch } from "@/lib/batch-history";
import { BatchStatusBadge } from "@/components/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export function ClosedBatchesTable({ batches, empty }: { batches: ClosedBatch[]; empty: string }) {
  return (
    <div className="rounded-lg border bg-card">
      {batches.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">{empty}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Batch</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Brew date</TableHead>
              <TableHead>Closed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.map((batch) => (
              <TableRow key={batch.id}>
                <TableCell>
                  <Link href={`/batches/${batch.id}`} className="font-medium hover:underline">{batchLabel(batch)}</Link>
                </TableCell>
                <TableCell><BatchStatusBadge status={batch.status} /></TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(batch.brewDate, "UTC")}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(batch.closedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
