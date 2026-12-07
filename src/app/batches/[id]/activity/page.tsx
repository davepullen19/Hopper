import { Suspense } from "react";
import { Prisma } from "@prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { MovementTypeBadge } from "@/components/status-badge";
import { prisma } from "@/lib/db";
import { formatDateTime, formatNumber, humanize } from "@/lib/utils";
import { getBatch } from "../get-batch";
import { BatchNoteForm } from "./batch-note-form";

export default async function BatchActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { batch, companyId } = await getBatch((await params).id);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Batch notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <BatchNoteForm key={batch.id} batchId={batch.id} />
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading notes…</p>}>
            <SavedBatchNotes batchId={batch.id} companyId={companyId} />
          </Suspense>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Suspense fallback={<HistoryLoading label="Loading stock movements…" />}>
          <BatchMovements batchId={batch.id} companyId={companyId} />
        </Suspense>
        <Suspense fallback={<HistoryLoading label="Loading event timeline…" />}>
          <BatchTimeline batchId={batch.id} companyId={companyId} />
        </Suspense>
      </div>
    </div>
  );
}

async function SavedBatchNotes({ batchId, companyId }: { batchId: string; companyId: string }) {
  const notes = await prisma.batchEvent.findMany({
    where: { companyId, batchId, type: "NOTE_ADDED", metadata: { equals: Prisma.DbNull }, notes: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true, notes: true },
  });

  return (
    <div className="space-y-2 border-t pt-4">
      <h3 className="text-sm font-medium">Saved notes</h3>
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      ) : (
        <ul className="divide-y">
          {notes.map((note) => (
            <li key={note.id} className="space-y-1 py-3">
              <time dateTime={note.createdAt.toISOString()} className="text-xs text-muted-foreground">
                {formatDateTime(note.createdAt)}
              </time>
              <p className="whitespace-pre-wrap break-words text-sm">{note.notes}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function BatchMovements({ batchId, companyId }: { batchId: string; companyId: string }) {
  const movements = await prisma.stockMovement.findMany({
    where: { companyId, batchId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      type: true,
      quantity: true,
      inventoryItem: { select: { name: true, unitOfMeasure: true } },
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Stock movements</CardTitle>
      </CardHeader>
      <CardContent>
        {movements.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No stock movements for this batch yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(m.createdAt)}
                  </TableCell>
                  <TableCell>{m.inventoryItem.name}</TableCell>
                  <TableCell>
                    <MovementTypeBadge type={m.type} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant={m.quantity >= 0 ? "success" : "warning"}
                    >
                      {m.quantity >= 0 ? "+" : ""}
                      {formatNumber(m.quantity)}{" "}
                      {m.inventoryItem.unitOfMeasure}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

async function BatchTimeline({ batchId, companyId }: { batchId: string; companyId: string }) {
  const events = await prisma.batchEvent.findMany({
    where: { companyId, batchId },
    orderBy: { createdAt: "desc" },
    select: { id: true, type: true, createdAt: true, notes: true },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Event timeline</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          {events.map((e) => (
            <li key={e.id} className="border-l-2 pl-4">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{humanize(e.type)}</Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(e.createdAt)}
                </span>
              </div>
              {e.notes && (
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                  {e.notes}
                </p>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function HistoryLoading({ label }: { label: string }) {
  return (
    <Card>
      <CardContent className="pt-6 text-sm text-muted-foreground" role="status">{label}</CardContent>
    </Card>
  );
}
