"use client";

import { batchStatusLabel } from "@/components/status-badge";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Play,
  FlaskConical,
  MoveRight,
  Gauge,
  StickyNote,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/form-field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ActionResult } from "@/lib/action-result";
import {
  startBatch,
  consumeIngredients,
  changeBatchStatus,
  recordYield,
  addBatchNote,
} from "@/app/actions/batches";

const STATUSES = [
  "PLANNED",
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
  "PACKAGED",
  "COMPLETE",
  "DUMPED",
] as const;

export function BatchActions({
  batchId,
  status,
  hasRecipe,
}: {
  batchId: string;
  status: string;
  hasRecipe: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // dialog open state
  const [statusOpen, setStatusOpen] = useState(false);
  const [yieldOpen, setYieldOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  // form fields
  const [newStatus, setNewStatus] = useState(status);
  const [statusNote, setStatusNote] = useState("");
  const [actualVolume, setActualVolume] = useState("");
  const [note, setNote] = useState("");

  function run(fn: () => Promise<ActionResult<unknown>>, success: string, onDone?: () => void) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        if (res.error) toast.warning(res.error);
        onDone?.();
        router.refresh();
      } else {
        toast.error(res.error ?? "Failed");
      }
    });
  }


  return (
    <Card>
      <CardHeader>
        <CardTitle>Actions</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {status === "PLANNED" && (
          <Button
            disabled={pending}
            onClick={() => run(() => startBatch(batchId), "Batch started")}
          >
            <Play className="h-4 w-4" /> Start brew
          </Button>
        )}

        <Button
          variant="outline"
          disabled={pending || !hasRecipe}
          title={hasRecipe ? "" : "Link a recipe first"}
          onClick={() =>
            run(() => consumeIngredients(batchId), "Ingredients consumed")
          }
        >
          <FlaskConical className="h-4 w-4" /> Consume ingredients
        </Button>

        <Button
          variant="outline"
          disabled={pending}
          onClick={() => setStatusOpen(true)}
        >
          <MoveRight className="h-4 w-4" /> Change status
        </Button>

        <Button
          variant="outline"
          disabled={pending}
          onClick={() => setYieldOpen(true)}
        >
          <Gauge className="h-4 w-4" /> Record actual yield
        </Button>

        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => setNoteOpen(true)}
        >
          <StickyNote className="h-4 w-4" /> Add note
        </Button>
      </CardContent>

      {/* Change status */}
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change status</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="New status">
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {batchStatusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Note (optional)">
              <Textarea
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                rows={2}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    changeBatchStatus({
                      batchId,
                      status: newStatus,
                      notes: statusNote,
                    }),
                  "Status updated",
                  () => setStatusOpen(false)
                )
              }
            >
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record yield */}
      <Dialog open={yieldOpen} onOpenChange={setYieldOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record actual yield</DialogTitle>
          </DialogHeader>
          <Field label="Actual volume (L)" required>
            <Input
              type="number"
              step="any"
              value={actualVolume}
              onChange={(e) => setActualVolume(e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setYieldOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    recordYield({
                      batchId,
                      actualVolume: Number(actualVolume),
                    }),
                  "Yield recorded",
                  () => setYieldOpen(false)
                )
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add note */}
      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add note</DialogTitle>
          </DialogHeader>
          <Field label="Note" required>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => addBatchNote({ batchId, notes: note }),
                  "Note added",
                  () => {
                    setNote("");
                    setNoteOpen(false);
                  }
                )
              }
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
