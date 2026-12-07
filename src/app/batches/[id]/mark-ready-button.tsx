"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { advanceBatch } from "@/app/actions/batches";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function MarkReadyButton({ batchId }: { batchId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      try {
        const result = await advanceBatch(batchId, "CONDITIONING");
        if (result.ok) toast.success("Batch ready to package");
        else toast.error(result.error ?? "Could not update the batch.");
      } catch {
        toast.error("Could not confirm the update. Check the current batch stage.");
      } finally {
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Mark ready to package <ArrowRight aria-hidden="true" /></Button>
      <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark ready to package?</DialogTitle>
            <DialogDescription>Confirm that conditioning is complete and the beer is ready to fill.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending} onClick={confirm}>{pending ? "Updating…" : "Mark ready to package"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
