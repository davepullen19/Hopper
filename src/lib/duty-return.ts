import { Prisma } from "@prisma/client";
import { z } from "zod";

export function dutyMonth(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit",
  }).format(date);
}

export const monthField = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);

export function monthWindow(month: string) {
  const start = new Date(month + "-01T00:00:00Z");
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  // Widen the query for British Summer Time. Membership is checked in London time.
  return { gte: new Date(start.getTime() - 86400000), lt: new Date(end.getTime() + 86400000) };
}

export const lotDutyInputs = z.object({
  abv: z.number().nullable(),
  volumeL: z.number().nullable(),
  packageType: z.string(),
});

export const reviewInput = z.object({
  treatment: z.enum(["STANDARD", "DRAUGHT", "ALREADY_PAID", "SUSPENDED", "EXPORT"]),
  abv: z.coerce.number().min(0).max(100),
  volumeL: z.coerce.number().positive().max(10000),
  capacityL: z.coerce.number().min(0).max(10000),
  sprRate: z.coerce.number().min(0).max(100).optional(),
  evidence: z.string().trim().min(1).max(500),
});

export const dutyReview = reviewInput.extend({
  effectiveAbv: z.number(),
  producedOn: z.string().date().optional(),
  reliefMethod: z.enum(["ANNUAL", "FULL"]).optional(),
  taxCode: z.string().nullable(),
  rate: z.number(),
  reviewedBy: z.string(),
  reviewedAt: z.string(),
});

export function dutyDay(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/London", dateStyle: "short" }).format(date);
}

export type DutyReview = z.infer<typeof dutyReview>;

export function beerRate(date: string, abv: number, draught: boolean, sprRate?: number) {
  if (abv <= 1.2) return { taxCode: null, rate: 0 };
  if (date < "2026-02" || date >= "2028-02") throw new Error("This period needs a verified HMRC rate table.");
  const next = date >= "2027-02";
  const low = abv < 3.5;
  const standard = low ? (draught ? 8.58 : 9.96) : (draught ? 19.45 : 22.58);
  const updated = low ? (draught ? 8.97 : 10.41) : (draught ? 20.34 : 23.61);
  const base = abv > 22 ? (next ? 35.54 : 33.99) : abv >= 8.5 ? (next ? 32.01 : 30.62) : next ? updated : standard;
  if (draught && abv >= 8.5) throw new Error("Draught Relief requires beer below 8.5% ABV.");
  if (sprRate !== undefined && (abv >= 8.5 || sprRate > base)) throw new Error("Check the applicable Small Producer Relief rate.");
  const taxCode = abv > 22 ? "341" : abv >= 8.5 ? "331" : sprRate !== undefined
    ? (draught ? (low ? "371" : "376") : (low ? "361" : "366"))
    : (draught ? (low ? "351" : "356") : (low ? "311" : "321"));
  return { taxCode, rate: sprRate ?? base };
}

export function dutyTotals(rows: { quantity: number; review: DutyReview }[]) {
  const groups = new Map<string, { taxCode: string; rate: number; litres: Prisma.Decimal; lpa: Prisma.Decimal }>();
  for (const { quantity, review } of rows) {
    if (!review.taxCode) continue;
    const key = review.taxCode + "/" + review.rate;
    const group = groups.get(key) ?? { taxCode: review.taxCode, rate: review.rate, litres: new Prisma.Decimal(0), lpa: new Prisma.Decimal(0) };
    const litres = new Prisma.Decimal(review.volumeL).times(quantity);
    group.litres = group.litres.plus(litres);
    group.lpa = group.lpa.plus(litres.times(review.effectiveAbv).div(100));
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({
    taxCode: group.taxCode, rate: group.rate, litres: group.litres.toFixed(4),
    lpa: group.lpa.toFixed(4), amount: group.lpa.times(group.rate).toFixed(2, Prisma.Decimal.ROUND_DOWN),
  }));
}
