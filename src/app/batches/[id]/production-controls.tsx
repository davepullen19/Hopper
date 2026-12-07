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

export function ProductionControls({ batchId, remainingL, products, packagingItems, tanks, targets, packaged, labelLots, canPlan, canRecord, canTransfer, defaultProductId, planVolumeL, usesPlannedVolume }: {
  batchId: string;
  remainingL: number | null;
  products: Product[];
  packagingItems: { id: string; name: string }[];
  tanks: Tank[];
  targets: Record<string, number>;
  packaged: Record<string, number>;
  labelLots: { id: string; productId: string; quantity: number; date: string }[];
  canPlan: boolean;
  canRecord: boolean;
  defaultProductId: string | null;
  planVolumeL: number | null;
  usesPlannedVolume: boolean;
  canTransfer: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [transferring, setTransferring] = useState(false);
  const [targetProduct, setTargetProduct] = useState("");
  const [targetUnits, setTargetUnits] = useState("");
  const planEditor = useRef<HTMLDetailsElement>(null);
  const planUnits = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const formats = products.filter(({ id }) =>
    targets[id] > 0 || packaged[id] > 0 || labelLots.some((lot) => lot.productId === id)
  );

  const plannedFormats = formats.filter(({ id }) => targets[id] > (packaged[id] ?? 0));
  const planVolumeKnown = plannedFormats.every(({ taxableVolumeL }) => taxableVolumeL != null && taxableVolumeL > 0);
  const plannedLitres = plannedFormats.reduce((sum, { id, taxableVolumeL }) =>
    sum + (targets[id] - (packaged[id] ?? 0)) * (taxableVolumeL ?? 0), 0);
  const unallocatedL = planVolumeL === null || !planVolumeKnown ? null : planVolumeL - plannedLitres;

  const draftPackVolume = products.find(({ id }) => id === targetProduct)?.taxableVolumeL;
  const draftUnits = Number(targetUnits);
  const draftLitres = draftPackVolume && draftPackVolume > 0 && Number.isSafeInteger(draftUnits) && draftUnits > 0
    ? Math.max(0, draftUnits - (packaged[targetProduct] ?? 0)) * draftPackVolume
    : null;

  function editPlan(id: string) {
    setTargetProduct(id);
    setTargetUnits(targets[id]?.toString() ?? "");
    if (planEditor.current) planEditor.current.open = true;
    planUnits.current?.focus();
  }

  function planSaved() {
    toast.success("Packaging plan updated");
    if (planEditor.current) planEditor.current.open = false;
    setTargetProduct("");
    setTargetUnits("");
  }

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
        <CardHeader>
          <CardTitle>{canPlan ? "Packaging by product" : "Packaging record"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canPlan && plannedFormats.length > 0 && (
            <div className="space-y-3 rounded-md border px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-sm font-medium">Beer allocation</h3>
                {planVolumeL !== null && (
                  <p className="text-sm text-muted-foreground">
                    {formatNumber(planVolumeL, 3)} L available{usesPlannedVolume ? " (estimated)" : ""}
                  </p>
                )}
              </div>
              {unallocatedL !== null && planVolumeL !== null && planVolumeL > 0 && (
                <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.min(100, plannedLitres / planVolumeL * 100)}%` }} />
                </div>
              )}
              <dl className="flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Allocated to packaging</dt>
                  <dd className="font-semibold tabular-nums">{planVolumeKnown ? `${formatNumber(plannedLitres, 3)} L` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{unallocatedL !== null && unallocatedL < -0.001 ? "Over available volume" : "Still unplanned"}</dt>
                  <dd className="font-semibold tabular-nums">{unallocatedL === null ? "—" : `${formatNumber(Math.abs(unallocatedL) <= 0.001 ? 0 : Math.abs(unallocatedL), 3)} L`}</dd>
                </div>
              </dl>
              {!planVolumeKnown && <p className="text-xs text-muted-foreground">Add the missing pack volumes to calculate the allocation.</p>}
              {planVolumeKnown && planVolumeL === null && <p className="text-xs text-muted-foreground">Available beer volume is unknown.</p>}
            </div>
          )}
          {formats.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {canRecord ? "Record what you filled or add a product to the plan." : canPlan ? "Add the products and quantities you expect to fill." : "No packaging was recorded."}
            </p>
          )}
          {formats.length > 0 && (
            <ul className="divide-y rounded-md border">
              {formats.map(({ id, name, unitSize, packageType, inventoryItem, taxableVolumeL }) => {
                const lots = labelLots.filter((lot) => lot.productId === id);
                const filled = packaged[id] ?? lots.reduce((sum, lot) => sum + lot.quantity, 0);
                const target = targets[id] ?? 0;
                const toFill = Math.max(0, target - filled);
                return (
                  <li key={id} className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm">
                        <p className="font-medium">{name}</p>
                        <p className="text-xs text-muted-foreground">{unitSize}</p>
                        <p className="mt-1 tabular-nums">
                          {target > 0 && <span>{formatNumber(target)} planned · </span>}
                          <span className="font-medium">{formatNumber(filled)} filled</span>
                          {target > 0 && canPlan && <span className="text-muted-foreground"> · {toFill > 0 ? `${formatNumber(toFill)} left on plan` : "Plan fulfilled"}</span>}
                        </p>
                        {canPlan && toFill > 0 && taxableVolumeL != null && taxableVolumeL > 0 && (
                          <p className="text-xs text-muted-foreground">{formatNumber(toFill * taxableVolumeL, 3)} L estimated for remaining units</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canPlan && <Button size="sm" variant="ghost" onClick={() => editPlan(id)}>{target ? "Edit plan" : "Plan quantity"}</Button>}
                        {canPlan && toFill > 0 && packageType !== "DRAFT" && (
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/labels/planned/${batchId}/${id}`} prefetch={false}>Print planned labels</Link>
                          </Button>
                        )}
                        {canRecord && (
                          <PackageBatchDialog batchId={batchId} defaultProductId={id} products={products}
                            packagingItems={packagingItems} remainingL={remainingL} fixedProduct
                            plan={target > 0 ? { target, filled } : undefined} />
                        )}
                      </div>
                    </div>
                    {filled > 0 && (lots.length > 0 || inventoryItem) && (
                      <details className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Recorded runs and stock</summary>
                        <ul className="mt-2 space-y-2 pl-3">
                          {lots.map((lot) => (
                            <li key={lot.id}>
                              {formatNumber(lot.quantity)} units · {lot.date} · <Link className="underline" href={`/labels/lots/${lot.id}`} prefetch={false}>Reprint labels</Link>
                            </li>
                          ))}
                          {inventoryItem && <li><Link className="underline" href={`/inventory?item=${inventoryItem.id}`}>View stock</Link></li>}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {canPlan && products.length > 0 && (
            <div className="flex flex-wrap items-start gap-2">
              <details className="w-full sm:w-auto sm:open:w-full" ref={planEditor}>
                <summary className="w-fit cursor-pointer rounded-md border px-3 py-2 text-sm font-medium">Plan a quantity</summary>
                <form className="mt-2 grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={(event) => run(event, () => savePackagingTarget(batchId, targetProduct, Number(targetUnits)), planSaved)}>
                  <label className="block text-sm">
                    Finished product
                    <select className="mt-1 block w-full rounded-md border bg-background p-2" required value={targetProduct} onChange={(event) => {
                      setTargetProduct(event.target.value);
                      setTargetUnits(targets[event.target.value]?.toString() ?? "");
                    }}>
                      <option value="">Choose product</option>
                      {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm">
                    Planned units
                    <Input ref={planUnits} className="mt-1" type="number" min="1" step="1" required value={targetUnits} onChange={(event) => setTargetUnits(event.target.value)} />
                  </label>
                  {draftLitres !== null && (
                    <p className="text-xs text-muted-foreground sm:col-span-2">
                      {formatNumber(draftLitres, 3)} L estimated for units still to fill
                    </p>
                  )}
                  <div className="flex gap-2 sm:col-span-2">
                    <Button size="sm" disabled={pending}>Save plan</Button>
                    {targets[targetProduct] > 0 && (
                      <Button size="sm" variant="ghost" type="button" disabled={pending} onClick={() => {
                        startTransition(async () => {
                          const result = await savePackagingTarget(batchId, targetProduct, 0);
                          if (!result.ok) {
                            toast.error(result.error);
                            return;
                          }
                          planSaved();
                          router.refresh();
                        });
                      }}>Remove plan</Button>
                    )}
                  </div>
                </form>
              </details>
              {canRecord && <PackageBatchDialog batchId={batchId} defaultProductId={defaultProductId}
                products={products} packagingItems={packagingItems} remainingL={remainingL}
                plans={Object.fromEntries(formats.filter(({ id }) => targets[id] > 0).map(({ id }) => [id, { target: targets[id], filled: packaged[id] ?? 0 }]))}
                secondary={formats.length > 0} />}
            </div>
          )}
        </CardContent>
      </Card>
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
