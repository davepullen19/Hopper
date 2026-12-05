"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveTank } from "@/app/actions/tanks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Tank = {
  code: string;
  name: string;
  capacityL: number;
  inService: boolean;
};

export function TankDialog({ tank }: { tank?: Tank }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(undefined);
    setPending(true);
    try {
      const result = await saveTank(tank?.code ?? null, {
        code: data.get("code"),
        name: data.get("name"),
        capacityL: data.get("capacityL"),
        inService: data.has("inService"),
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    } catch {
      setError("The tank could not be saved. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant={tank ? "outline" : "default"} size={tank ? "sm" : "default"} onClick={() => {
        setError(undefined);
        setOpen(true);
      }}>
        {tank ? "Edit" : "Add tank"}
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tank ? `Edit ${tank.code}` : "Add tank"}</DialogTitle>
            <DialogDescription>The permanent code identifies this tank on printed QR labels.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <fieldset className="space-y-4" disabled={pending}>
              {!tank && (
                <label className="grid gap-1 text-sm font-medium">
                  Tank code
                  <Input name="code" placeholder="Auto if left blank" maxLength={40} />
                </label>
              )}
              <label className="grid gap-1 text-sm font-medium">
                Tank name
                <Input name="name" defaultValue={tank?.name} placeholder="Fermenter 3" maxLength={100} required />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Capacity (L)
                <Input name="capacityL" type="number" step="any" min="0" defaultValue={tank?.capacityL} required />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="inService" defaultChecked={tank?.inService ?? true} />
                In service
              </label>
            </fieldset>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" type="button" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save tank"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
