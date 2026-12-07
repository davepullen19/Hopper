"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { addInventoryStock } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/form-field";
import { readStockDetails } from "@/lib/inventory-details";
import { formatNumber } from "@/lib/utils";

export function AddStockButton({ item, compact = false }: {
  item: { id: string; name: string; unitOfMeasure: string; currentQuantity: number; supplier: string | null; stockDetails?: unknown };
  compact?: boolean;
}) {
  const supplierListId = useId();
  const suppliers = [...new Set(readStockDetails(item.stockDetails).supplierOffers.map((offer) => offer.supplier))];
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const receiptId = useRef("");
  const inFlight = useRef(false);
  const pendingReceipt = useRef<Record<string, string | number | File> & { quantity: number } | null>(null);
  const amount = Number(quantity);
  const valid = Number.isFinite(amount) && amount > 0;

  function show() {
    receiptId.current = crypto.randomUUID();
    setQuantity("");
    pendingReceipt.current = null;
    setAwaitingConfirmation(false);
    setError("");
    setOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || inFlight.current) return;
    const form = pendingReceipt.current ?? {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      id: receiptId.current, inventoryItemId: item.id, quantity: amount,
    };
    pendingReceipt.current = form;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await addInventoryStock(form);
      if (!result.ok) {
        pendingReceipt.current = null;
        setAwaitingConfirmation(false);
        setError(result.error ?? "Could not add stock.");
        return;
      }
      setOpen(false);
      toast.success(`Added ${formatNumber(form.quantity, 4)} ${item.unitOfMeasure} to ${item.name}`);
    } catch {
      setAwaitingConfirmation(true);
      setError("Could not confirm the receipt. Retry to check whether it was saved.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant={compact ? "outline" : "default"} size={compact ? "sm" : "default"} onClick={show}>
        <Plus aria-hidden="true" /> Add stock
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!inFlight.current) setOpen(value); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add stock</DialogTitle>
            <DialogDescription>{item.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <fieldset disabled={saving || awaitingConfirmation} className="space-y-4">
              <Field label={`Quantity received (${item.unitOfMeasure})`} required>
                <Input autoFocus required type="number" step="any" inputMode="decimal" aria-label={`Quantity received in ${item.unitOfMeasure}`} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
              </Field>
              <p className="flex flex-wrap justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                <span>On hand <strong>{formatNumber(item.currentQuantity, 4)} {item.unitOfMeasure}</strong></span>
                {valid && <span>After receipt <strong>{formatNumber(item.currentQuantity + amount, 4)} {item.unitOfMeasure}</strong></span>}
              </p>
              <details className="rounded-md border px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">Delivery details <span className="font-normal text-muted-foreground">· Optional</span></summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Supplier">
                    <Input name="supplier" aria-label="Supplier" list={supplierListId} defaultValue={item.supplier ?? ""} maxLength={120} />
                    <datalist id={supplierListId}>{suppliers.map((supplier) => <option key={supplier} value={supplier} />)}</datalist>
                  </Field>
                  <Field label="Supplier batch code"><Input name="lotCode" aria-label="Supplier batch code" maxLength={100} /></Field>
                  <Field label="Expiry date"><Input name="expiryDate" aria-label="Expiry date" type="date" /></Field>
                  <Field label="Storage location"><Input name="location" aria-label="Storage location" maxLength={100} /></Field>
                  <Field label={`Landed cost per ${item.unitOfMeasure} (£)`}><Input name="unitCost" aria-label="Landed cost per unit in pounds" type="number" step="any" min="0" /></Field>
                  <Field label="Reference or note"><Input name="notes" aria-label="Reference or note" maxLength={1000} /></Field>
                </div>
              </details>
            </fieldset>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!valid || saving}>{saving ? "Adding stock…" : awaitingConfirmation ? "Retry receipt" : "Add stock"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
