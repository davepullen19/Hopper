"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { emptyBatchTank, recordVesselChange, savePackagingTarget } from "@/app/actions/batches";
import type { ActionResult } from "@/lib/action-result";
import { formatNumber } from "@/lib/utils";

type Product = { id: string; name: string; unitSize: string; packageType: string; inventoryItem: { id: string } | null };
type Tank = { code: string; name: string };

export function ProductionControls({ batchId, vessel, remainingL, products, tanks, targets, packaged, labelLots, canPlan, canTransfer, canEmpty }: {
  batchId: string;
  vessel: string | null;
  remainingL: number | null;
  products: Product[];
  tanks: Tank[];
  targets: Record<string, number>;
  packaged: Record<string, number>;
  labelLots: { id: string; productId: string; quantity: number; date: string }[];
  canPlan: boolean;
  canTransfer: boolean;
  canEmpty: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"transfer" | "empty" | null>(null);
  const [targetProduct, setTargetProduct] = useState("");
  const [targetUnits, setTargetUnits] = useState("");
  const router = useRouter();
  const formats = products.filter(({ id }) => targets[id] || packaged[id] || labelLots.some((lot) => lot.productId === id));

  function run(event: FormEvent<HTMLFormElement>, save: (data: FormData) => Promise<ActionResult>, onSuccess?: () => void) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await save(data);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onSuccess?.();
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader><CardTitle>Packaging</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {canPlan && (
            <p className="text-sm text-muted-foreground">
              {remainingL !== null ? `${formatNumber(remainingL)} L beer remaining` : "Beer remaining is unavailable until yield and package volumes are known."}
            </p>
          )}
          {formats.length === 0 && <p className="text-sm text-muted-foreground">No packaging planned or recorded for this batch.</p>}
          {formats.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr><th scope="col">Product</th><th scope="col">Planned</th><th scope="col">Packaged from batch</th><th scope="col">Labels</th></tr>
                </thead>
                <tbody>
                  {formats.map(({ id, name, unitSize, packageType, inventoryItem }) => (
                    <tr key={id} className="border-b">
                      <th scope="row" className="py-2 pr-2 text-left font-medium">{name} · {unitSize}</th>
                      <td>{targets[id] ?? "—"}</td>
                      <td>
                        {packaged[id] ?? 0}
                        {inventoryItem && ((packaged[id] ?? 0) > 0 || labelLots.some((lot) => lot.productId === id)) && (
                          <Link className="block whitespace-nowrap text-xs underline" href={`/inventory?item=${inventoryItem.id}`}>View stock</Link>
                        )}
                      </td>
                      <td className="space-y-1 py-2 pl-2">
                        {canPlan && (targets[id] ?? 0) > (packaged[id] ?? 0) && packageType !== "DRAFT" && (
                          <Link className="block underline" href={`/labels/planned/${batchId}/${id}`} prefetch={false}>Print labels</Link>
                        )}
                        {labelLots.filter((lot) => lot.productId === id).map((lot) => (
                          <Link key={lot.id} className="block underline" href={`/labels/lots/${lot.id}`} prefetch={false}>
                            Reprint labels <span className="block text-xs text-muted-foreground">{lot.quantity} units · {lot.date}</span>
                          </Link>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
          )}
          {canPlan && products.length > 0 && (
            <form className="space-y-2" onSubmit={(event) => run(event, () => savePackagingTarget(batchId, targetProduct, Number(targetUnits)))}>
              <label className="block text-sm">
                Packaging target
                <select className="mt-1 block w-full rounded-md border bg-background p-2" required value={targetProduct} onChange={(event) => {
                  const id = event.target.value;
                  setTargetProduct(id);
                  setTargetUnits(targets[id]?.toString() ?? "");
                }}>
                  <option value="">Choose product</option>
                  {products.map(({ id, name, unitSize }) => <option key={id} value={id}>{name} · {unitSize}</option>)}
                </select>
              </label>
              <label className="block text-sm">
                Planned units (0 removes target)
                <Input className="mt-1" type="number" min="0" step="1" required value={targetUnits} onChange={(event) => setTargetUnits(event.target.value)} />
              </label>
              <Button size="sm" variant="outline" disabled={pending}>Save target</Button>
            </form>
          )}
        </CardContent>
      </Card>
      {(canTransfer || canEmpty) && (
        <Card>
          <CardHeader><CardTitle>Tank</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {canTransfer && <Button size="sm" variant="outline" onClick={() => setMode(mode === "transfer" ? null : "transfer")}>Transfer to tank</Button>}
              {canEmpty && <Button size="sm" variant="outline" onClick={() => setMode(mode === "empty" ? null : "empty")}>Empty tank</Button>}
            </div>
            {mode === "transfer" && canTransfer && (
              <form className="space-y-2" onSubmit={(event) => run(event, (data) => recordVesselChange(batchId, {
                vessel: data.get("vessel"), movedL: Number(data.get("movedL")), lossL: Number(data.get("lossL")),
              }), () => setMode(null))}>
                <label className="block text-sm">Destination tank
                  <select name="vessel" className="mt-1 block w-full rounded-md border bg-background p-2" required>
                    <option value="">Choose tank</option>
                    {tanks.map(({ code, name }) => <option key={code} value={code}>{code} · {name}</option>)}
                  </select>
                </label>
                <label className="block text-sm">Litres transferred
                  <Input name="movedL" type="number" min="0.001" step="any" required />
                </label>
                <label className="block text-sm">Litres lost (optional)
                  <Input name="lossL" type="number" min="0" step="any" />
                </label>
                <Button size="sm" disabled={pending}>Record transfer</Button>
              </form>
            )}
            {mode === "empty" && canEmpty && (
              <form className="space-y-2" onSubmit={(event) => run(event, (data) => emptyBatchTank(batchId, {
                remainingL: Number(data.get("remainingL")), reason: data.get("reason"),
              }), () => setMode(null))}>
                <p className="text-sm text-muted-foreground">Close this batch and flag {vessel} for cleaning if it is registered.</p>
                <label className="block text-sm">Litres remaining at emptying
                  <Input name="remainingL" type="number" min="0" step="any" defaultValue={remainingL === null ? undefined : Number(remainingL.toFixed(3))} required />
                </label>
                <label className="block text-sm">Reason
                  <Input name="reason" maxLength={1000} required />
                </label>
                <Button size="sm" disabled={pending}>Confirm empty tank</Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
