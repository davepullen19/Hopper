"use client";

import { batchStatusLabel } from "@/components/status-badge";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  MoveRight,
  StickyNote,
  Pencil,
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
  changeBatchStatus,
  addBatchNote,
  renameBatch,
} from "@/app/actions/batches";

const STATUSES = [
  "PLANNED",
  "BREWED",
  "FERMENTING",
  "CONDITIONING",
  "READY_TO_PACKAGE",
  "COMPLETE",
  "DUMPED",
] as const;

export function BatchActions({
  batchId,
  status,
  nickname,
  recipeName,
}: {
  batchId: string;
  status: string;
  nickname: string;
  recipeName?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // dialog open state
  const [statusOpen, setStatusOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(nickname);

  // form fields
  const [newStatus, setNewStatus] = useState(status === "PACKAGED" ? "READY_TO_PACKAGE" : status);
  const [statusNote, setStatusNote] = useState("");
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
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => setStatusOpen(true)}
        >
          <MoveRight className="h-4 w-4" /> Change status manually
        </Button>

        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => setNoteOpen(true)}
        >
          <StickyNote className="h-4 w-4" /> Add note
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setNicknameDraft(nickname);
            setNicknameOpen(true);
          }}
        >
          <Pencil className="size-4" /> Edit nickname
        </Button>
      </CardContent>

      <Dialog open={nicknameOpen} onOpenChange={setNicknameOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit nickname</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            run(() => renameBatch(batchId, nicknameDraft), "Batch nickname updated", () => setNicknameOpen(false));
          }}>
            <Field label="Nickname (optional)">
              <Input value={nicknameDraft} onChange={(event) => setNicknameDraft(event.target.value)} placeholder={recipeName ?? "Batch code only"} readOnly={pending} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setNicknameOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
