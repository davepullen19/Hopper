"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { completeBatch } from "@/app/actions/batches";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/utils";

export function CompleteBatchButton({ batchId, vessel, remainingL, alreadyClosed = false, hasUnfilledPlan = false }: {
  batchId: string;
  vessel: string | null;
  remainingL: number | null;
  alreadyClosed?: boolean;
  hasUnfilledPlan?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [litres, setLitres] = useState("");
  const [error, setError] = useState("");
  const tank = vessel?.trim() || null;
  const label = alreadyClosed ? "Empty tank" : "Complete batch";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setError("");
    startTransition(async () => {
      try {
        const result = await completeBatch(batchId, {
          vessel: tank,
          remainingL: tank ? Number(litres) : undefined,
          reason: String(form.get("reason") ?? ""),
        });
        if (!result.ok) {
          setError(result.error ?? "Could not complete this action.");
          return;
        }
        toast.success(alreadyClosed ? "Tank emptied" : "Batch completed", {
          description: result.data?.cleaningTank ? `${result.data.cleaningTank} now needs cleaning.` : undefined,
        });
        setOpen(false);
        router.refresh();
      } catch {
        setError("Could not confirm the update. Refresh the batch to check its status.");
      }
    });
  }

  return (
    <>
      <Button variant="outline" onClick={() => {
        setLitres(remainingL === null ? "" : String(Number(remainingL.toFixed(3))));
        setError("");
        setOpen(true);
      }}>
        <Check aria-hidden="true" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              {tank
                ? `Confirm that ${tank} is empty. A registered tank will move to Needs cleaning and stay unavailable until cleaning is logged.`
                : "Once your final packaging run is recorded, complete the batch here."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            {tank ? (
              <>
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Litres left before emptying</span>
                  <Input type="number" min="0" step="any" required value={litres} onChange={(event) => setLitres(event.target.value)} />
                </label>
                {Number(litres) > 0 && (
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>What happened to the remaining beer?</span>
                    <Input name="reason" required maxLength={1000} />
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" required /> Tank {tank} is empty
                </label>
              </>
            ) : remainingL !== null && remainingL > 0 && (
              <p className="text-sm font-medium">{formatNumber(remainingL, 3)} L are still recorded as unpackaged.</p>
            )}
            {hasUnfilledPlan && <p className="rounded-md bg-muted p-3 text-sm">Some planned units are still unfilled. Completing the batch closes packaging for these products.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : label}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
