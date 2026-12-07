"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Gauge } from "lucide-react";
import { toast } from "sonner";
import { recordYield } from "@/app/actions/batches";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PackagingVolume } from "@/lib/production";
import { cn, formatNumber } from "@/lib/utils";

export function BatchYield({ batchId, vessel, actualVolume, remainingL, progress }: {
  batchId: string;
  vessel: string | null;
  actualVolume: number | null;
  remainingL: number | null;
  progress: PackagingVolume;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [volume, setVolume] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const missing = actualVolume === null;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !volume.trim()) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await recordYield({
          batchId, measuredRemainingL: Number(volume),
          basis: { vessel, packagedL: progress.packagedL, lossL: progress.lossL },
        });
        if (!result.ok) {
          setError(result.error ?? "Could not record yield.");
          return;
        }
        toast.success("Batch yield saved");
        setOpen(false);
        router.refresh();
      } catch {
        setError("Could not save yield. Try again.");
      }
    });
  }

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2.5",
      missing && "border-amber-500/25 bg-amber-500/5")}>
      <div className="flex items-start gap-2.5">
        {missing ? <Gauge className="mt-0.5 size-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          : <Check className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />}
        <div>
          <p className="text-sm font-medium">{missing ? "Actual yield needed" : `Actual yield · ${formatNumber(actualVolume, 3)} L`}</p>
          {!progress.volumeKnown ? (
            <p className="text-xs text-muted-foreground">A recorded packaging run is missing its pack volume. Hopper can’t reconcile a new reading yet.</p>
          ) : missing && (
            <p className="text-xs text-muted-foreground">Measure the beer available to package and enter that reading.</p>
          )}
        </div>
      </div>
      <Button variant={missing ? "default" : "outline"} size="sm" disabled={!progress.volumeKnown} onClick={() => {
        setVolume(remainingL === null ? "" : String(Number(remainingL.toFixed(3))));
        setError("");
        setOpen(true);
      }}>{missing ? "Record yield" : "Edit yield"}</Button>
      <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{missing ? "Record actual yield" : "Edit actual yield"}</DialogTitle>
            <DialogDescription>
              Enter what you measure now. Hopper accounts for the packaging and transfer losses you’ve already logged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{vessel ? `Measured volume in ${vessel} (L)` : "Measured beer available to package (L)"}</span>
              <Input autoFocus required type="number" min="0" step="any" inputMode="decimal" value={volume}
                onChange={(event) => setVolume(event.target.value)} />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending || !volume.trim()}>{pending ? "Saving…" : "Save yield"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
