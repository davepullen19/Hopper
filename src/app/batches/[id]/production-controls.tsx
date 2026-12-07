"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { recordVesselChange, savePackagingTarget } from "@/app/actions/batches";
import type { ActionResult } from "@/lib/action-result";
import { PackageBatchDialog } from "./package-batch-dialog";
import { formatNumber } from "@/lib/utils";

type Product = { id: string; name: string; unitSize: string; taxableVolumeL: number | null; packageType: string; inventoryItem: { id: string } | null };
type Tank = { code: string; name: string };

export function ProductionControls({ batchId, remainingL, packagedL, products, packagingItems, tanks, targets, packaged, labelLots, canPlan, canRecord, canTransfer }: {
  batchId: string;
  remainingL: number | null;
  packagedL: number | null;
  products: Product[];
  packagingItems: { id: string; name: string }[];
  tanks: Tank[];
  targets: Record<string, number>;
  packaged: Record<string, number>;
  labelLots: { id: string; productId: string; quantity: number; date: string }[];
  canPlan: boolean;
  canRecord: boolean;
  canTransfer: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [transferring, setTransferring] = useState(false);
  const [targetProduct, setTargetProduct] = useState("");
  const [targetUnits, setTargetUnits] = useState("");
  const planEditor = useRef<HTMLDetailsElement>(null);
  const planUnits = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const recordedFormats = products.filter(({ id }) => packaged[id] || labelLots.some((lot) => lot.productId === id));
  const plannedFormats = products.filter(({ id }) => targets[id] > 0);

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
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Packaged</p>
              <p className="font-semibold tabular-nums">{packagedL === null ? "Pack volume missing" : `${formatNumber(packagedL, 3)} L`}</p>
            </div>
            {canPlan && <div>
              <p className="text-xs text-muted-foreground">Left to package</p>
              <p className="font-semibold tabular-nums">{remainingL === null ? "Yield or pack volume missing" : `${formatNumber(remainingL, 3)} L`}</p>
            </div>}
          </div>
          {recordedFormats.length === 0 ? (
            <p className="text-sm text-muted-foreground">No completed runs yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr><th scope="col">Finished product</th><th scope="col">Units filled</th><th scope="col">Run labels</th></tr>
                </thead>
                <tbody>
                  {recordedFormats.map(({ id, name, inventoryItem }) => (
                    <tr key={id} className="border-b">
                      <th scope="row" className="py-2 pr-2 text-left font-medium">{name}</th>
                      <td>{formatNumber(packaged[id] ?? labelLots.filter((lot) => lot.productId === id).reduce((sum, lot) => sum + lot.quantity, 0))}</td>
                      <td className="space-y-1 py-2 pl-2">
                        {labelLots.filter((lot) => lot.productId === id).map((lot) => (
                          <Link key={lot.id} className="block underline" href={`/labels/lots/${lot.id}`} prefetch={false}>
                            Reprint labels <span className="block text-xs text-muted-foreground">{lot.quantity} units · {lot.date}</span>
                          </Link>
                        ))}
                        {inventoryItem && <Link className="block whitespace-nowrap text-xs underline" href={`/inventory?item=${inventoryItem.id}`}>View stock</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      {canPlan && products.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-3">
              <h3 className="text-sm font-semibold">Packaging plan</h3>
              <p className="mt-1 text-xs text-muted-foreground">Choose what to fill ahead of time. When a product is filled, record the actual units from its plan.</p>
            </div>
            {plannedFormats.length > 0 && (
              <ul className="mt-3 divide-y rounded-md border px-3">
                {plannedFormats.map(({ id, name, packageType }) => {
                  const filled = packaged[id] ?? 0;
                  const stillPlanned = Math.max(0, targets[id] - filled);
                  return <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <p className="font-medium">{name}</p>
                      <p className="text-xs text-muted-foreground">{formatNumber(targets[id])} planned · {formatNumber(filled)} filled · {stillPlanned === 0 ? "Plan complete" : `${formatNumber(stillPlanned)} to fill`}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => {
                        setTargetProduct(id);
                        setTargetUnits(String(targets[id]));
                        if (planEditor.current) planEditor.current.open = true;
                        planUnits.current?.focus();
                      }}>Edit plan</Button>
                      {stillPlanned > 0 && packageType !== "DRAFT" && (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/labels/planned/${batchId}/${id}`} prefetch={false}>Print planned labels</Link>
                        </Button>
                      )}
                      {canRecord && stillPlanned > 0 && (
                        <PackageBatchDialog batchId={batchId} defaultProductId={id} products={products}
                          packagingItems={packagingItems} remainingL={remainingL} plan={{ target: targets[id], filled }} />
                      )}
                    </div>
                  </li>;
                })}
              </ul>
            )}
            <details className="mt-3 rounded-md border px-3 py-2" ref={planEditor} open={plannedFormats.length === 0 ? true : undefined}>
              <summary className="cursor-pointer text-sm font-medium">Set planned quantities</summary>
              <form className="mt-3 space-y-2" onSubmit={(event) => run(event, () => savePackagingTarget(batchId, targetProduct, Number(targetUnits)), () => toast.success("Packaging plan saved"))}>
                <label className="block text-sm">
                  Product to plan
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
                  Units to plan (0 removes the plan)
                  <Input ref={planUnits} className="mt-1" type="number" min="0" step="1" required value={targetUnits} onChange={(event) => setTargetUnits(event.target.value)} />
                </label>
                <Button size="sm" variant="outline" disabled={pending}>Save plan</Button>
              </form>
            </details>
          </CardContent>
        </Card>
      )}
      {canTransfer && (
        <Card>
          <CardHeader><CardTitle>Tank</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setTransferring(!transferring)}>Transfer to tank</Button>
            </div>
            {transferring && (
              <form className="space-y-2" onSubmit={(event) => run(event, (data) => recordVesselChange(batchId, {
                vessel: data.get("vessel"), movedL: Number(data.get("movedL")), lossL: Number(data.get("lossL")),
              }), () => setTransferring(false))}>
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
          </CardContent>
        </Card>
      )}
    </>
  );
}
