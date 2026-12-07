"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { addBatchNote } from "@/app/actions/batches";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function BatchNoteForm({ batchId }: { batchId: string }) {
  const titleId = useId();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const notes = note.trim();
    if (!notes || pending) return;

    setError("");
    startTransition(async () => {
      try {
        const result = await addBatchNote({ batchId, notes });
        if (!result.ok) {
          setError(result.error ?? "Could not save the note. Try again.");
          return;
        }
        setNote("");
        toast.success("Note added to activity");
      } catch {
        setError("Could not save the note. Try again.");
      }
    });
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <label htmlFor={titleId} className="sr-only">New batch note</label>
      <Textarea
        id={titleId}
        placeholder="Add an observation or handover note…"
        rows={3}
        value={note}
        readOnly={pending}
        onChange={(event) => setNote(event.target.value)}
        required
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending || !note.trim()}>
        {pending ? "Saving…" : "Add note"}
      </Button>
    </form>
  );
}
