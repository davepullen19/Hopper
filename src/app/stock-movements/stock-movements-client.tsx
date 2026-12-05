"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime, formatNumber, humanize } from "@/lib/utils";

export type MovementRow = {
  id: string;
  createdAt: Date;
  itemName: string;
  unit: string;
  type: string;
  quantity: number;
  notes: string | null;
  batchId: string | null;
  batchCode: string | null;
  orderId: string | null;
  orderNumber: string | null;
};

const movementReasons: Record<string, string> = {
  PURCHASE: "Stock received",
  CONSUME: "Ingredients used",
  PRODUCE: "Finished goods added",
  PACKAGE: "Packaging materials used",
  ADJUSTMENT: "Stock adjustment",
  ALLOCATE: "Reserved for order",
  RETURN: "Returned to stock",
};

const directions = [
  { value: "all", label: "All" },
  { value: "in", label: "Stock in" },
  { value: "out", label: "Stock out" },
] as const;

function movementReason(movement: MovementRow) {
  if (movement.type === "RETURN" && movement.orderNumber) {
    return "Released from order";
  }
  return movementReasons[movement.type] ?? humanize(movement.type);
}

function movementNote(movement: MovementRow) {
  const { type, notes, batchCode, orderNumber } = movement;
  if (
    (batchCode && type === "PRODUCE" && notes === "Packaged from batch") ||
    (batchCode && type === "PACKAGE" && notes === "Packaging used for batch") ||
    (orderNumber && type === "ALLOCATE" && notes === `Allocated to order ${orderNumber}`) ||
    (orderNumber && type === "RETURN" && notes === `Returned from cancelled order ${orderNumber}`)
  ) {
    return null;
  }
  return notes;
}

const columns: ColumnDef<MovementRow>[] = [
  {
    accessorKey: "itemName",
    header: "Item",
    cell: ({ row }) => <span className="whitespace-nowrap font-medium">{row.original.itemName}</span>,
  },
  {
    accessorKey: "quantity",
    header: () => <div className="text-right">Change</div>,
    cell: ({ row }) => {
      const { quantity, unit } = row.original;
      return (
        <div className="whitespace-nowrap text-right font-medium tabular-nums">
          {quantity > 0 ? "+" : ""}{formatNumber(quantity)}{" "}
          <span className="font-normal text-muted-foreground">{unit}</span>
        </div>
      );
    },
  },
  {
    id: "reason",
    header: "Reason",
    accessorFn: (movement) =>
      [movementReason(movement), movement.batchCode, movement.orderNumber, movement.notes]
        .filter(Boolean)
        .join(" "),
    cell: ({ row }) => {
      const movement = row.original;
      const notes = movementNote(movement);
      return (
        <div>
          <div className="whitespace-nowrap leading-5">{movementReason(movement)}</div>
          <div className="flex h-4 items-center gap-x-2 whitespace-nowrap text-xs text-muted-foreground">
            {movement.batchId && (
              <Link href={`/batches/${movement.batchId}`} className="underline underline-offset-2 hover:text-foreground">
                Batch {movement.batchCode}
              </Link>
            )}
            {movement.orderId && (
              <Link href={`/orders/${movement.orderId}`} className="underline underline-offset-2 hover:text-foreground">
                Order {movement.orderNumber}
              </Link>
            )}
            {notes && <span className="max-w-48 truncate sm:max-w-72" title={notes}>{notes}</span>}
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: "createdAt",
    header: "When",
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {formatDateTime(row.original.createdAt)}
      </span>
    ),
  },
];

export function StockMovementsClient({
  movements,
}: {
  movements: MovementRow[];
}) {
  const [direction, setDirection] = useState<(typeof directions)[number]["value"]>("all");
  const [reason, setReason] = useState("ALL");
  const data = useMemo(() => movements.filter((movement) => {
    if (direction === "in" && movement.quantity <= 0) return false;
    if (direction === "out" && movement.quantity >= 0) return false;
    return reason === "ALL" || movementReason(movement) === reason;
  }), [movements, direction, reason]);
  const reasons = Array.from(new Set(movements.map(movementReason))).sort((a, b) =>
    a.localeCompare(b)
  );

  return (
    <div className="space-y-3 [&_tbody_tr]:h-14">
      <div role="group" aria-label="Stock direction" className="inline-flex gap-1 rounded-lg border bg-card p-1">
        {directions.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            variant={direction === value ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={direction === value}
            onClick={() => setDirection(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <DataTable
        columns={columns}
        data={data}
        searchPlaceholder="Search item, batch, or order…"
        pageSize={20}
        toolbar={
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger aria-label="Filter by reason" className="w-full sm:w-[210px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All reasons</SelectItem>
              {reasons.map((label) => (
                <SelectItem key={label} value={label}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </div>
  );
}
