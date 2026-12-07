"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { BatchStatus } from "@prisma/client";
import { ArrowRight, Check, FlaskConical, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { advanceBatch, consumeIngredients } from "@/app/actions/batches";
import { BatchStatusBadge, batchStatusAccent } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PackagingVolume } from "@/lib/production";
import { MarkReadyButton } from "./mark-ready-button";
import { isReadyToPackage } from "@/lib/batch-status";
import { BatchYield } from "./batch-yield";
import { CompleteBatchButton } from "./complete-batch-button";
import { cn, formatNumber } from "@/lib/utils";

const stages = [
  { status: "PLANNED", label: "Planned" },
  { status: "BREWED", label: "Brewing" },
  { status: "FERMENTING", label: "Fermenting" },
  { status: "CONDITIONING", label: "Conditioning" },
  { status: "READY_TO_PACKAGE", label: "Ready to package" },
  { status: "COMPLETE", label: "Complete" },
] as const;

const nextActions = {
  PLANNED: { label: "Start brew", description: "Move the batch to Brewing. Hopper records a brew date if one isn’t already set." },
  BREWED: { label: "Start fermentation", description: "Move the batch to Fermenting and record the change in Activity." },
  FERMENTING: { label: "Start conditioning", description: "Move the batch to Conditioning and record the change in Activity." },
};

export function BatchProgress({ batchId, status, vessel, actualVolume, remainingL, yieldProgress, ingredientState }: {
  batchId: string;
  status: BatchStatus;
  vessel: string | null;
  actualVolume: number | null;
  remainingL: number | null;
  yieldProgress: PackagingVolume | null;
  ingredientState: "recorded" | "pending" | null;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<keyof typeof nextActions | "ingredients" | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = isReadyToPackage(status);
  const displayedStatus = ready ? "READY_TO_PACKAGE" : status;
  const accent = batchStatusAccent(status);
  const current = stages.findIndex((stage) => stage.status === displayedStatus);
  const next = status === "PLANNED" || status === "BREWED" || status === "FERMENTING" ? status : null;
  const confirmation = confirming === "ingredients"
    ? { label: "Record ingredient use", description: "Deduct the linked recipe’s quantities, scaled to this batch, from inventory and record them in Activity." }
    : confirming && nextActions[confirming];

  function advance() {
    if (!confirming || pending) return;
    const from = confirming;
    startTransition(async () => {
      try {
        const result = from === "ingredients" ? await consumeIngredients(batchId) : await advanceBatch(batchId, from);
        if (result.ok) toast.success(from === "ingredients" ? "Ingredient use recorded" : "Batch stage updated");
        else toast.error(result.error ?? "Could not update the batch.");
      } catch {
        toast.error("Could not verify the update. Refresh the batch before trying again.");
      } finally {
        setConfirming(null);
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Batch progress</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {current < 0 ? <BatchStatusBadge status={status} /> : (
          <ol className="grid py-1 sm:grid-cols-6" aria-label="Batch stages">
            {stages.map(({ status: stage, label }, index) => {
              const active = index === current && displayedStatus !== "COMPLETE";
              const complete = index < current || displayedStatus === "COMPLETE";
              const finished = stage === "COMPLETE" && displayedStatus === "COMPLETE";
              return (
                <li key={stage} aria-current={active ? "step" : undefined}
                  className="relative flex min-h-12 items-start gap-3 sm:flex-col sm:gap-2 sm:pr-3">
                  {index < stages.length - 1 && (
                    <span aria-hidden="true" className={cn(
                      "absolute -bottom-3 left-[11px] top-3 w-0.5 sm:bottom-auto sm:left-3 sm:h-0.5 sm:w-full",
                      complete ? "bg-foreground/70" : "bg-border",
                    )} />
                  )}
                  <span aria-hidden="true" className={cn(
                    "relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 bg-card",
                    complete && !finished && "border-foreground bg-foreground text-background",
                    finished && cn("border-current", accent),
                    active && cn("border-current", accent),
                    !active && !complete && "border-border",
                  )}>
                    {complete && <Check className="size-3.5" strokeWidth={2.5} />}
                    {active && (
                      <>
                        <span className="batch-stage-radar pointer-events-none absolute inset-0 rounded-full border border-current" />
                        <span className="batch-stage-radar batch-stage-radar-echo pointer-events-none absolute inset-0 rounded-full border border-current" />
                        <span className="relative size-2 rounded-full bg-current" />
                      </>
                    )}
                  </span>
                  <div className="pb-3 sm:pb-0">
                    <p className={cn("text-sm leading-6", active || complete ? "font-medium" : "text-muted-foreground")}>{label}</p>
                    <p className={cn("text-xs", active || finished ? cn("font-medium", accent) : "text-muted-foreground")}>
                      {complete ? "Done" : active ? "Current" : "Upcoming"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {ready && yieldProgress && (
          <BatchYield batchId={batchId} vessel={vessel} actualVolume={actualVolume} remainingL={remainingL} progress={yieldProgress} />
        )}
        {(next || ready || status === "CONDITIONING") && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            {ready ? (
              <>
                <p className="text-sm text-muted-foreground">
                  {remainingL === null ? "Record packaging runs, then complete the batch." : `${formatNumber(remainingL)} L remaining to package`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href={`/batches/${batchId}/packaging`}>Open packaging <ArrowRight /></Link>
                  </Button>
                  <CompleteBatchButton batchId={batchId} vessel={vessel} remainingL={remainingL} />
                </div>
              </>
            ) : status === "CONDITIONING" ? (
              <div className="flex flex-wrap gap-2">
                <MarkReadyButton batchId={batchId} />
                <Button asChild variant="outline">
                  <Link href={`/batches/${batchId}/packaging`}>Plan packaging</Link>
                </Button>
              </div>
            ) : next && (
              <Button onClick={() => setConfirming(next)} disabled={pending}>
                {nextActions[next].label} <ArrowRight />
              </Button>
            )}
          </div>
        )}
        {ingredientState && (ingredientState === "recorded" || status !== "PLANNED") && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div className="flex items-center gap-3">
              {ingredientState === "recorded"
                ? <Check className="size-4 text-muted-foreground" aria-hidden="true" />
                : <FlaskConical className="size-4 text-muted-foreground" aria-hidden="true" />}
              <div>
                <p className="text-sm font-medium">{ingredientState === "recorded" ? "Ingredient use recorded" : "Ingredient use to record"}</p>
                <Link className="text-xs text-muted-foreground underline-offset-4 hover:underline" href={`/batches/${batchId}/ingredients`}>View recipe quantities</Link>
              </div>
            </div>
            {ingredientState === "pending" && (
              <Button variant="outline" onClick={() => setConfirming("ingredients")} disabled={pending}>
                Record ingredient use
              </Button>
            )}
          </div>
        )}
      </CardContent>
      <Dialog open={!!confirming} onOpenChange={(open) => { if (!open && !pending) setConfirming(null); }}>
        {confirmation && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{confirmation.label}</DialogTitle>
              <DialogDescription>{confirmation.description}</DialogDescription>
              {confirming === "PLANNED" && ingredientState === "pending" && (
                <p className="text-sm text-muted-foreground">Once you’ve used the ingredients, record them from Batch progress to update inventory.</p>
              )}
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => setConfirming(null)}>Cancel</Button>
              <Button disabled={pending} onClick={advance}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                {pending ? "Updating batch…" : confirmation.label}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
