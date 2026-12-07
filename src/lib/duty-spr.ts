import { Prisma, type DutyProductionYear } from "@prisma/client";
import { z } from "zod";
import { beerRate } from "@/lib/duty-return";

export function productionYear(month: string) {
  return Number(month.slice(0, 4)) - Number(month.endsWith("-01"));
}

export const rateFields = [
  ["lowStandard", "Under 3.5% · standard"],
  ["lowDraught", "Under 3.5% · draught"],
  ["midStandard", "3.5% to under 8.5% · standard"],
  ["midDraught", "3.5% to under 8.5% · draught"],
] as const;

export const verifiedRatesSchema = z.object({
  lowStandard: z.number().min(0).max(100).optional(),
  lowDraught: z.number().min(0).max(100).optional(),
  midStandard: z.number().min(0).max(100).optional(),
  midDraught: z.number().min(0).max(100).optional(),
});

type RateBand = readonly [end: number, marginal: number, cumulative: number];

// HMRC Schedule 9 lookup tables effective 1 February 2026.
type RateCategory = (typeof rateFields)[number][0];
const bands2026: Record<RateCategory, RateBand[]> = {
  lowStandard: [[5, 9.96, 0], [50, 2.53, 49.80], [100, 1.52, 163.74], [200, 0.51, 239.71], [600, 0, 290.35], [1000, 0, 290.35], [4500, -0.08, 290.35]],
  lowDraught: [[5, 8.58, 0], [50, 2.18, 42.90], [100, 1.31, 141.06], [200, 0.44, 206.50], [600, 0, 250.12], [1000, 0, 250.12], [4500, -0.07, 250.12]],
  midStandard: [[5, 20.67, 0], [112.5, 11.48, 103.34], [225, 10.33, 1337.72], [450, 5.74, 2500.33], [900, 3.44, 3792.12], [1350, 0, 5342.27], [4500, -1.70, 5342.27]],
  midDraught: [[5, 17.80, 0], [112.5, 9.89, 89.02], [225, 8.90, 1152.29], [450, 4.95, 2153.74], [900, 2.97, 3266.46], [1350, 0, 4601.73], [4500, -1.46, 4601.73]],
};

// Schedule 9 as published in the November 2026 Budget resolutions, effective 1 February 2027.
const bands2027: Record<RateCategory, RateBand[]> = {
  lowStandard: [[5, 10.41, 0], [112.5, 5.80, 52.05], [225, 5.22, 675.38], [450, 2.90, 1262.35], [900, 1.74, 1914.67], [1350, 0, 2696.54], [4500, -0.86, 2696.54]],
  lowDraught: [[5, 8.97, 0], [112.5, 5, 44.85], [225, 4.50, 581.95], [450, 2.50, 1087.77], [900, 1.50, 1650.42], [1350, 0, 2325.60], [4500, -0.74, 2325.60]],
  midStandard: [[5, 22.81, 0], [112.5, 13.15, 114.05], [225, 11.83, 1527.76], [450, 6.58, 2859.02], [900, 3.94, 4338.49], [1350, 0, 6111.78], [4500, -1.94, 6111.78]],
  midDraught: [[5, 19.54, 0], [112.5, 11.33, 97.70], [225, 10.20, 1315.61], [450, 5.67, 2462.58], [900, 3.40, 3738.43], [1350, 0, 5269.44], [4500, -1.67, 5269.44]],
};

const annualBands: Partial<Record<number, Record<RateCategory, RateBand[]>>> = { 2026: bands2026, 2027: bands2027 };

export function hasAutomaticSprRates(year: number) {
  return Boolean(annualBands[year]);
}

export function annualBeerDuty(month: string, abv: number, draught: boolean, profile?: DutyProductionYear) {
  if (abv <= 1.2 || abv >= 8.5) return beerRate(month, abv, draught);
  if (!profile) throw new Error("Confirm the lot’s production year in Annual duty settings.");
  if (!profile.claimRelief || profile.previousActualHl.gt(4500) || profile.currentEstimateHl.gt(4500)) {
    return beerRate(month, abv, draught);
  }
  const key = abv < 3.5 ? (draught ? "lowDraught" : "lowStandard") : (draught ? "midDraught" : "midStandard");
  let sprRate = verifiedRatesSchema.safeParse(profile.verifiedRates).data?.[key];
  const table = annualBands[profile.year]?.[key];
  if (table) {
    const volume = profile.previousActualHl.isZero() ? profile.currentEstimateHl : profile.previousActualHl;
    const index = table.findIndex(([end]) => volume.lte(end));
    if (volume.lte(0) || index < 0) throw new Error("Confirm a positive production amount in Annual duty settings.");
    const [, marginal, cumulative] = table[index];
    const start = table[index - 1]?.[0] ?? 0;
    const discount = volume.minus(start).times(marginal).plus(cumulative).div(volume).toDecimalPlaces(2, Prisma.Decimal.ROUND_CEIL);
    const base = beerRate(`${profile.year}-02`, abv, draught).rate;
    sprRate = Prisma.Decimal.max(0, new Prisma.Decimal(base).minus(discount)).toNumber();
  }
  if (sprRate === undefined) throw new Error("Enter the verified HMRC rate for this beer category in Annual duty settings.");
  // The reduced rate follows the product. The dispatch month can have a different headline rate.
  const taxCode = key === "lowStandard" ? "361" : key === "lowDraught" ? "371" : key === "midStandard" ? "366" : "376";
  return { taxCode, rate: sprRate, sprRate };
}
