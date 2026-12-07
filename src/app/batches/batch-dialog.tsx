"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { batchSchema, newBatchSchema, type NewBatchInput } from "@/lib/validations";
import { createBatch, updateBatch } from "@/app/actions/batches";

export type RecipeOption = {
  id: string;
  name: string;
  productId: string | null;
};
export type ProductOption = { id: string; name: string };

export type BatchDefaults = {
  id: string;
  code: string;
  name: string;
  recipeId: string | null;
  productId: string | null;
  plannedVolume: number;
  vessel: string | null;
  brewDate: Date | null;
  plannedPackageDate: Date | null;
  notes: string | null;
};

function toDateInput(d: Date | null | undefined) {
  if (!d) return "";
  return new Date(d).toISOString().slice(0, 10);
}

export function BatchDialog({
  batch,
  nextBatchCode,
  recipes,
  tanks = [],
  products = [],
  open,
  onOpenChange,
}: {
  batch?: BatchDefaults;
  nextBatchCode?: string | null;
  recipes: RecipeOption[];
  tanks?: { code: string; label: string; inService: boolean; capacityL: number }[];
  products?: ProductOption[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [overridingCode, setOverridingCode] = useState(false);
  const [volumeEdited, setVolumeEdited] = useState(false);
  const displayedCode = batch?.code ?? nextBatchCode ?? "";
  const {
    control,
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NewBatchInput>({
    resolver: zodResolver(batch ? batchSchema : newBatchSchema),
    defaultValues: {
      code: batch?.code ?? "",
      name: batch?.name ?? "",
      recipeId: batch?.recipeId ?? "",
      productId: batch?.productId ?? "",
      plannedVolume: batch?.plannedVolume ?? 0,
      vessel: batch?.vessel ?? "",
      brewDate: toDateInput(batch?.brewDate),
      plannedPackageDate: toDateInput(batch?.plannedPackageDate),
      notes: batch?.notes ?? "",
    },
  });

  function onRecipeChange(v: string) {
    const id = v === "none" ? "" : v;
    setValue("recipeId", id);
    const recipe = recipes.find((r) => r.id === id);
    if (batch && recipe?.productId) setValue("productId", recipe.productId);
  }

  function onTankChange(value: string) {
    const tank = tanks.find((option) => option.code === value);
    setValue("vessel", tank?.code ?? "");
    if (!volumeEdited) setValue("plannedVolume", tank?.capacityL ?? 0, { shouldValidate: !!tank });
    if (!volumeEdited && !tank) clearErrors("plannedVolume");
  }

  function changeOpen(next: boolean) {
    if (!next) {
      setOverridingCode(false);
      clearErrors("code");
      setValue("code", batch?.code ?? "");
    }
    onOpenChange(next);
  }

  async function onSubmit(values: NewBatchInput) {
    if (overridingCode && !values.code) {
      setError("code", { message: "Enter a batch code." });
      return;
    }
    const res = batch
      ? await updateBatch(batch.id, values)
      : await createBatch(values);
    if (res.ok) {
      toast.success(batch ? "Batch updated" : "Planned batch created");
      reset();
      setVolumeEdited(false);
      changeOpen(false);
      router.refresh();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{batch ? "Edit batch" : "New batch"}</DialogTitle>
          {!batch && <DialogDescription>New batches start as Planned.</DialogDescription>}
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {!batch && (
          <Field label="Tank" error={errors.vessel?.message}>
            <Select value={watch("vessel") || "unassigned"} onValueChange={onTankChange}>
              <SelectTrigger aria-label="Tank">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Assign later</SelectItem>
                {tanks.map((tank) => (
                  <SelectItem key={tank.code} value={tank.code} disabled={!tank.inService}>{tank.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {tanks.length > 0
              ? <p className="text-xs text-muted-foreground">Shows what’s in each tank now.</p>
              : <Link href="/settings/brewery" className="text-xs underline">Register tanks in Brewery setup</Link>}
          </Field>
          )}
          <div className={batch ? "grid grid-cols-2 gap-4" : undefined}>
            <div className="space-y-2">
              <Field label="Batch code" required={overridingCode} error={errors.code?.message}>
                {overridingCode ? (
                  <Input aria-label="Batch code" key="manual" {...register("code")} />
                ) : (
                  <Input aria-label="Batch code" key="locked" value={displayedCode} readOnly placeholder="Set a prefix or override" />
                )}
              </Field>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setValue("code", overridingCode ? batch?.code ?? "" : displayedCode);
                  clearErrors("code");
                  setOverridingCode(!overridingCode);
                }}
              >
                {overridingCode ? (batch ? "Keep existing code" : "Use automatic code") : "Override"}
              </Button>
            </div>
            {batch && (
              <Field label="Nickname (optional)" error={errors.name?.message}>
                <Input {...register("name")} placeholder={recipes.find(({ id }) => id === watch("recipeId"))?.name ?? "Batch code only"} />
              </Field>
            )}
          </div>
          <div className={batch ? "grid grid-cols-2 gap-4" : undefined}>
            <Field label="Recipe">
              <Select
                value={watch("recipeId") || "none"}
                onValueChange={onRecipeChange}
              >
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {recipes.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {batch && (
              <Field label="Product">
                <Select
                  value={watch("productId") || "none"}
                  onValueChange={(v) =>
                    setValue("productId", v === "none" ? "" : v)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Planned volume (L)"
              required
              error={errors.plannedVolume?.message}
              hint={batch ? undefined : watch("vessel") ? "Defaults to tank capacity. Adjust as needed." : "Enter a volume if you’re assigning the tank later."}
            >
              <Controller
                control={control}
                name="plannedVolume"
                render={({ field }) => (
                  <Input
                    {...field}
                    type="number"
                    step="any"
                    aria-label="Planned volume (L)"
                    value={field.value || ""}
                    onChange={(event) => {
                      setVolumeEdited(event.target.value !== "");
                      field.onChange(event.target.value);
                    }}
                  />
                )}
              />
            </Field>
            {batch && (
              <Field label="Vessel / tank" error={errors.vessel?.message}>
                <Input {...register("vessel")} placeholder="FV3" />
              </Field>
            )}
          </div>
          <Field label="Brew date" error={errors.brewDate?.message}>
            <Input type="date" {...register("brewDate")} />
          </Field>
          <Field label="Planned packaging date" error={errors.plannedPackageDate?.message}>
            <Input type="date" {...register("plannedPackageDate")} />
          </Field>
          <Field label="Notes" error={errors.notes?.message}>
            <Textarea {...register("notes")} rows={2} />
          </Field>
          {!batch && (
            <details className="rounded-md border px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium">More options</summary>
              <div className="pt-3">
                <Field label="Nickname (optional)" error={errors.name?.message}>
                  <Input {...register("name")} placeholder={recipes.find(({ id }) => id === watch("recipeId"))?.name ?? "Batch code only"} />
                </Field>
              </div>
            </details>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => changeOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
