"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveCodeSettings } from "@/app/actions/brewery-codes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CodePrefixForm({ batchPrefix, tankPrefix, nextBatch, nextTank }: {
  batchPrefix: string;
  tankPrefix: string;
  nextBatch: string | null;
  nextTank: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    setSaved(false);
    setError(undefined);
    try {
      const result = await saveCodeSettings({
        batchPrefix: values.get("batchPrefix"),
        tankPrefix: values.get("tankPrefix"),
      });
      if (result.ok) {
        setSaved(true);
        router.refresh();
      } else {
        setError(result.error);
      }
    } catch {
      setError("Could not save the code prefixes. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="prefix-heading">
      <h2 id="prefix-heading" className="text-lg font-semibold">Code prefixes</h2>
      <p className="text-sm text-muted-foreground">
        Hopper fills in the next batch code when you add a batch. Leave the tank code blank to use its next number. Existing codes stay the same.
      </p>
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={pending}>
        <label className="grid gap-1 text-sm font-medium">
          Batch prefix
          <Input name="batchPrefix" defaultValue={batchPrefix} placeholder="MAC" maxLength={25} />
          <span className="font-normal text-muted-foreground">{nextBatch ? `Next batch code ${nextBatch}` : "Enter batch codes manually"}</span>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Tank prefix
          <Input name="tankPrefix" defaultValue={tankPrefix} placeholder="TNK" maxLength={25} />
          <span className="font-normal text-muted-foreground">{nextTank ? `Next tank code ${nextTank}` : "Enter tank codes manually"}</span>
        </label>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save prefixes"}</Button>
      {saved && <p role="status" className="text-sm">Prefixes saved.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
