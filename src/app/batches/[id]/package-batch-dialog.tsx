"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { packageBatch } from "@/app/actions/batches";
import { Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function PackageBatchDialog({ batchId, defaultProductId, hasVessel, products, packagingItems }: {
  batchId: string;
  defaultProductId: string | null;
  hasVessel: boolean;
  products: { id: string; name: string; unitSize: string }[];
  packagingItems: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [packageOpen, setPackageOpen] = useState(false);
  const [finalRun, setFinalRun] = useState(false);
  const [pkgProduct, setPkgProduct] = useState(defaultProductId ?? "");
  const [pkgUnits, setPkgUnits] = useState("");
  const [pkgItem, setPkgItem] = useState("");
  const [pkgPerUnit, setPkgPerUnit] = useState("1");

  function recordPackaging() {
    startTransition(async () => {
      const result = await packageBatch({
        batchId,
        productId: pkgProduct,
        units: Number(pkgUnits),
        finalRun,
        packagingItemId: pkgItem || undefined,
        packagingPerUnit: Number(pkgPerUnit || 1),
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
      <Button disabled={pending} onClick={() => { setFinalRun(false); setPackageOpen(true); }}>
        <PackageCheck className="h-4 w-4" /> Package into finished goods
      </Button>
      <Dialog open={packageOpen} onOpenChange={setPackageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Package into finished goods</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Finished-goods product" required>
              <Select value={pkgProduct} onValueChange={setPkgProduct}>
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
            </Field>
            <Field label="Units produced" required>
              <Input
                type="number"
                value={pkgUnits}
                onChange={(e) => setPkgUnits(e.target.value)}
                placeholder="480"
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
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
            {!hasVessel && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={finalRun} onChange={(event) => setFinalRun(event.target.checked)} />
                Close batch after this run
              </label>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPackageOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending} onClick={recordPackaging}>
              Package
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </>
  );
}
