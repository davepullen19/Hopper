"use client";

import { useState } from "react";
import Link from "next/link";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { saveInventoryDetails } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type readStockDetails } from "@/lib/inventory-details";
import { formatCurrency, formatNumber } from "@/lib/utils";

export function InventoryDetailsForm({ itemId, unit, details, ingredients, raw }: {
  itemId: string;
  unit: string;
  details: ReturnType<typeof readStockDetails>;
  ingredients: { id: string; name: string; unitOfMeasure: string }[];
  raw: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { control, register, handleSubmit, reset, formState: { isSubmitting } } = useForm({ defaultValues: details });
  const offers = useFieldArray({ control, name: "supplierOffers" });
  const substitutions = useFieldArray({ control, name: "substitutions" });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle>Suppliers &amp; substitutions</CardTitle>
        {!editing && <Button variant="outline" size="sm" onClick={() => { reset(details); setEditing(true); }}>Edit details</Button>}
      </CardHeader>
      <CardContent>
        {editing ? (
          <form className="space-y-4" onSubmit={handleSubmit(async (values) => {
            try {
              const result = await saveInventoryDetails(itemId, values);
              if (!result.ok) { toast.error(result.error); return; }
              setEditing(false);
              toast.success("Inventory details saved");
            } catch {
              toast.error("Could not save inventory details.");
            }
          })}>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">Supplier packs</legend>
              {offers.fields.map((field, index) => (
                <div key={field.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">Supplier<Input required {...register(`supplierOffers.${index}.supplier`)} /></label>
                  <label className="space-y-1 text-xs">Supplier SKU<Input {...register(`supplierOffers.${index}.sku`)} /></label>
                  <label className="space-y-1 text-xs">Pack size ({unit})<Input required type="number" step="any" min="0" {...register(`supplierOffers.${index}.packSize`)} /></label>
                  <label className="space-y-1 text-xs">Pack price (£)<Input type="number" step="any" min="0" {...register(`supplierOffers.${index}.packPrice`)} /></label>
                  <Button type="button" size="sm" variant="ghost" onClick={() => offers.remove(index)}>Remove supplier pack</Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => offers.append({ supplier: "", sku: "", packSize: 1 })}>Add supplier pack</Button>
            </fieldset>
            {raw && <fieldset className="space-y-3 border-t pt-3">
              <legend className="text-sm font-medium">Recipe substitutions</legend>
              {substitutions.fields.map((field, index) => (
                <div key={field.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">Replacement ingredient
                    <select className="block h-9 w-full rounded-md border bg-background px-2 text-sm" required {...register(`substitutions.${index}.itemId`)}>
                      <option value="">Choose an ingredient</option>
                      {ingredients.map((ingredient) => <option value={ingredient.id} key={ingredient.id}>{ingredient.name} ({ingredient.unitOfMeasure})</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">Quantity per 1 {unit}<Input required type="number" step="any" min="0" {...register(`substitutions.${index}.multiplier`)} /></label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => substitutions.remove(index)}>Remove substitution</Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => substitutions.append({ itemId: "", multiplier: 1 })}>Add substitution</Button>
            </fieldset>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save details"}</Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            {!details.supplierOffers.length && !details.substitutions.length && <p className="text-muted-foreground">No supplier packs or substitutions saved.</p>}
            {details.supplierOffers.map((offer, index) => (
              <div key={index} className="flex flex-wrap justify-between gap-2">
                <span>{offer.supplier}{offer.sku && <span className="ml-2 text-muted-foreground">{offer.sku}</span>}</span>
                <span>{formatNumber(offer.packSize, 4)} {unit}{offer.packPrice !== undefined && ` · ${formatCurrency(offer.packPrice)} per pack · ${formatCurrency(offer.packPrice / offer.packSize)} per ${unit}`}</span>
              </div>
            ))}
            {details.substitutions.map(({ itemId, multiplier }) => {
              const ingredient = ingredients.find((option) => option.id === itemId);
              return ingredient && <p key={itemId}>
                <Link href={`/inventory/${itemId}`} className="underline">{ingredient.name}</Link>
                <span className="ml-2 text-muted-foreground">{formatNumber(multiplier, 4)} {ingredient.unitOfMeasure} per 1 {unit}</span>
              </p>;
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
