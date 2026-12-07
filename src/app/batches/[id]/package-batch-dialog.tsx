"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { packageBatch } from "@/app/actions/batches";
import { formatNumber } from "@/lib/utils";
import { Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function PackageBatchDialog({ batchId, defaultProductId, products, packagingItems, remainingL, plan: fixedPlan, plans, fixedProduct = false, secondary = false }: {
  batchId: string;
  defaultProductId: string | null;
  products: { id: string; name: string; unitSize: string; taxableVolumeL: number | null }[];
  packagingItems: { id: string; name: string }[];
  remainingL: number | null;
  plan?: { target: number; filled: number };
  plans?: Record<string, { target: number; filled: number }>;
  fixedProduct?: boolean;
  secondary?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [packageOpen, setPackageOpen] = useState(false);
  const [pkgProduct, setPkgProduct] = useState(defaultProductId ?? "");
  const [pkgUnits, setPkgUnits] = useState("");
  const [pkgItem, setPkgItem] = useState("");
  const [pkgPerUnit, setPkgPerUnit] = useState("1");
  const [finishPlan, setFinishPlan] = useState(false);

  const plan = fixedPlan ?? plans?.[pkgProduct];
  const product = products.find(({ id }) => id === pkgProduct);
  const units = Number(pkgUnits);
  const validUnits = Number.isSafeInteger(units) && units > 0;
  const leftInPlan = plan ? Math.max(0, plan.target - plan.filled) : 0;
  const afterRun = Math.max(0, leftInPlan - units);
  const canFinishShort = !!plan && validUnits && afterRun > 0;
  const runLitres = product?.taxableVolumeL && validUnits ? product.taxableVolumeL * units : null;
  const overRemaining = runLitres !== null && remainingL !== null && runLitres > remainingL + 0.001;

  function recordPackaging() {
    if (pending || !product || !validUnits || overRemaining) return;
    startTransition(async () => {
      const result = await packageBatch({
        batchId,
        productId: pkgProduct,
        units: Number(pkgUnits),
        packagingItemId: pkgItem || undefined,
        packagingPerUnit: Number(pkgPerUnit || 1),
        finishPlanAt: canFinishShort && finishPlan ? plan?.target : undefined,
      });
      if (!result.ok) {
        toast.error(result.error ?? "Failed");
        return;
      }
      toast.success("Packaging run saved");
      if (result.error) toast.warning(result.error);
      setPkgUnits("");
      setPackageOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button size={fixedProduct ? "sm" : "default"} variant={secondary ? "outline" : "default"} disabled={pending} onClick={() => {
        setPkgProduct(defaultProductId ?? "");
        const initialPlan = fixedPlan ?? plans?.[defaultProductId ?? ""];
        setPkgUnits(initialPlan && initialPlan.target > initialPlan.filled ? String(initialPlan.target - initialPlan.filled) : "");
        setFinishPlan(false);
        setPkgItem("");
        setPkgPerUnit("1");
        setPackageOpen(true);
      }}>
        <PackageCheck className="h-4 w-4" /> {fixedProduct ? "Record filled units" : secondary ? "Choose product to record" : "Record filled units"}
      </Button>
      <Dialog open={packageOpen} onOpenChange={(open) => { if (!pending) setPackageOpen(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{fixedProduct ? `Record filled units · ${product?.name ?? "Product"}` : "Record filled units"}</DialogTitle>
            <DialogDescription>Enter the units you filled in this run. Saving adds finished stock and updates the litres left to package.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {!fixedProduct && <Field label="What did you fill?" required>
              <Select value={pkgProduct} onValueChange={(id) => {
                setPkgProduct(id);
                const selectedPlan = plans?.[id];
                setPkgUnits(selectedPlan && selectedPlan.target > selectedPlan.filled ? String(selectedPlan.target - selectedPlan.filled) : "");
                setFinishPlan(false);
              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select product" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.unitSize})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>}
            {plan && <p className="text-sm text-muted-foreground">{formatNumber(plan.target)} planned · {formatNumber(plan.filled)} already filled</p>}
            <Field label="Units filled" required hint={product ? `One unit is ${product.unitSize}.` : undefined}>
              <Input
                autoFocus type="number" min="1" step="1" aria-label="Units filled"
                value={pkgUnits}
                onChange={(e) => setPkgUnits(e.target.value)}
              />
            </Field>
            {canFinishShort && (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p className="font-medium">{finishPlan ? "This product’s plan will be complete." : `${formatNumber(afterRun)} units will stay on the plan.`}</p>
                <label className="flex items-start gap-2 text-muted-foreground">
                  <input className="mt-1" type="checkbox" checked={finishPlan} onChange={(event) => setFinishPlan(event.target.checked)} />
                  Finish this product at {formatNumber((plan?.filled ?? 0) + units)} units
                </label>
              </div>
            )}
            {product && validUnits && runLitres === null && (
              <p className="text-sm text-muted-foreground">This product has no volume per unit. Hopper can record the units, but can’t calculate the litres.</p>
            )}
            {runLitres !== null && (
              <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
                {formatNumber(runLitres, 3)} L in this run
                {remainingL !== null && !overRemaining && ` · ${formatNumber(Math.max(0, remainingL - runLitres), 3)} L left after saving`}
                {overRemaining && <span className="block text-destructive">This run exceeds the beer left to package.</span>}
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-medium">Track packaging materials <span className="font-normal text-muted-foreground">· Optional</span></summary>
              <div className="mt-2 grid grid-cols-2 gap-4">
                <Field label="Packaging material (optional)">
                  <Select
                    value={pkgItem || "none"}
                    onValueChange={(v) => setPkgItem(v === "none" ? "" : v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {packagingItems.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Packaging per unit">
                  <Input
                    type="number"
                    step="any"
                    value={pkgPerUnit}
                    onChange={(e) => setPkgPerUnit(e.target.value)}
                  />
                </Field>
              </div>
            </details>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPackageOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !product || !validUnits || overRemaining} onClick={recordPackaging}>
              {pending ? "Saving…" : "Save packaging run"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </>
  );
}
