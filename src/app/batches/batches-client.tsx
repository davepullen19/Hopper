"use client";

import { useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import type { Batch, Tank } from "@prisma/client";

import { DataTable } from "@/components/data-table";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { BatchStatusBadge, batchStatusLabel } from "@/components/status-badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BatchDialog,
  type BatchDefaults,
  type RecipeOption,
  type ProductOption,
} from "./batch-dialog";
import { batchLabel, batchSubtitle } from "@/lib/batch-label";
import { deleteBatch } from "@/app/actions/batches";
import { formatDate, formatNumber } from "@/lib/utils";

type BatchRow = BatchDefaults & Pick<Batch, "status" | "actualVolume"> & {
  product: { name: string } | null;
  recipe: { name: string } | null;
  displayBrewDate: Date | null;
  activeTank: boolean;
  tankAge: string | null;
};

const STATUSES = [
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
  "READY_TO_PACKAGE",
] as const;

export function BatchesClient({
  view,
  batches,
  recipes,
  products,
  nextBatchCode,
  tanks,
}: {
  view: "active" | "planned";
  batches: BatchRow[];
  recipes: RecipeOption[];
  products: ProductOption[];
  nextBatchCode: string | null;
  tanks: Pick<Tank, "code" | "capacityL" | "inService" | "cleaningDueAt" | "paaCompletedAt">[];
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<BatchRow | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");

  const tankOptions = tanks.map((tank) => {
    const assigned = batches.filter((batch) => batch.vessel?.trim().toUpperCase() === tank.code);
    const current = assigned.filter((batch) => ["BREWED", "FERMENTING", "CONDITIONING", "READY_TO_PACKAGE", "PACKAGED"].includes(batch.status));
    const planned = assigned.filter((batch) => batch.status === "PLANNED").length;
    const occupancy = current.length ? current.map(batchLabel).join(", ") : "Empty";
    const details = [`${formatNumber(tank.capacityL)} L`, occupancy];
    if (planned > 0) details.push(`${planned} planned`);
    if (!tank.inService) details.push("Out of service");
    if (tank.cleaningDueAt && !tank.paaCompletedAt) details.push("Needs cleaning");
    return { code: tank.code, capacityL: tank.capacityL, label: [tank.code, ...details].join(" · "), inService: tank.inService };
  });

  const visible = batches.filter((batch) => (batch.status === "PLANNED") === (view === "planned"));
  const data =
    statusFilter === "ALL"
      ? visible
      : visible.filter((b) => b.status === statusFilter || (statusFilter === "READY_TO_PACKAGE" && b.status === "PACKAGED"));

  const columns: ColumnDef<BatchRow>[] = [
    {
      accessorKey: "code",
      header: "Code",
      cell: ({ row }) => (
        <Link
          href={`/batches/${row.original.id}`}
          className="font-medium hover:underline"
        >
          {row.original.code}
        </Link>
      ),
    },
    { id: "beer", accessorFn: (batch) => batchSubtitle(batch) ?? "", header: "Recipe / nickname", cell: ({ getValue }) => getValue<string>() || "—" },
    {
      id: "product",
      header: "Product",
      cell: ({ row }) => row.original.product?.name ?? "—",
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <BatchStatusBadge status={row.original.status} />,
    },
    {
      id: "volume",
      header: "Volume (L)",
      cell: ({ row }) => (
        <span>
          {formatNumber(row.original.plannedVolume)}
          {row.original.actualVolume != null && (
            <span className="text-muted-foreground">
              {" "}
              / {formatNumber(row.original.actualVolume)}
            </span>
          )}
        </span>
      ),
    },
    {
      id: "brewDate",
      header: "Brew date",
      cell: ({ row }) => {
        const { displayBrewDate: brewDate, status } = row.original;
        return <span className="whitespace-nowrap">
          {brewDate ? formatDate(brewDate, "UTC") : "—"}
          {brewDate && status === "PLANNED" && <span className="ml-1.5 text-xs text-muted-foreground">Planned</span>}
        </span>;
      },
    },
    {
      id: "tank",
      header: "Tank",
      cell: ({ row }) => {
        const { vessel, activeTank, tankAge } = row.original;
        return vessel ? (
          <div className="whitespace-nowrap">
            <span>{vessel}</span>
            {activeTank && <p className="text-xs text-muted-foreground">{tankAge ?? "Start unknown"}</p>}
          </div>
        ) : "—";
      },
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setEditing(row.original)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <ConfirmButton
            title="Delete batch?"
            description={`Delete batch "${row.original.code}" and its events.`}
            confirmLabel="Delete"
            successMessage="Batch deleted"
            action={() => deleteBatch(row.original.id)}
            trigger={
              <Button variant="ghost" size="icon">
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            }
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={data}
        searchPlaceholder="Search batches…"
        emptyMessage={visible.length > 0 ? "No batches match your search or filters."
          : view === "planned" ? "There are no planned batches at the moment."
          : "There are no active brews at the moment."}
        toolbar={
          <div className="flex gap-2">
            {view === "active" && <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {batchStatusLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>}
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New batch
            </Button>
          </div>
        }
      />
      <BatchDialog
        recipes={recipes}
        tanks={tankOptions}
        nextBatchCode={nextBatchCode}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
      {editing && (
        <BatchDialog
          batch={{
            id: editing.id,
            code: editing.code,
            name: editing.name,
            recipeId: editing.recipeId,
            productId: editing.productId,
            plannedVolume: editing.plannedVolume,
            vessel: editing.vessel,
            brewDate: editing.brewDate,
            plannedPackageDate: editing.plannedPackageDate,
            notes: editing.notes,
          }}
          recipes={recipes}
          products={products}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
    </>
  );
}
