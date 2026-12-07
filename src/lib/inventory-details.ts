import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const optionalPrice = z.preprocess(
  (value) => value === "" || value === null ? undefined : value,
  z.coerce.number().finite().nonnegative().optional(),
);

export const receiptSchema = z.object({
  id: z.string().uuid(),
  inventoryItemId: z.string().min(1),
  quantity: z.coerce.number().finite().positive("Enter a quantity greater than zero."),
  supplier: text(120).default(""),
  lotCode: text(100).default(""),
  expiryDate: z.union([z.literal(""), z.string().date()]).default(""),
  location: text(100).default(""),
  unitCost: optionalPrice,
  notes: text(1000).default(""),
});

export const supplierOfferSchema = z.object({
  supplier: text(120).pipe(z.string().min(1)),
  sku: text(100).default(""),
  packSize: z.coerce.number().finite().positive(),
  packPrice: optionalPrice,
});

export const substitutionSchema = z.object({
  itemId: z.string().min(1),
  multiplier: z.coerce.number().finite().positive(),
});

export const stockDetailsSchema = z.object({
  supplierOffers: z.array(supplierOfferSchema).max(30).default([]),
  substitutions: z.array(substitutionSchema).max(30).default([]),
});

export function readStockDetails(value: unknown) {
  const result = stockDetailsSchema.safeParse(value);
  return result.success ? result.data : { supplierOffers: [], substitutions: [] };
}

export function readReceipt(value: unknown) {
  const result = receiptSchema.omit({ id: true, inventoryItemId: true, quantity: true, notes: true }).safeParse(value);
  return result.success ? result.data : null;
}
