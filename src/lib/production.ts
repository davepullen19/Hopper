import type { Prisma } from "@prisma/client";

export async function getPackagingProgress(db: Prisma.TransactionClient, companyId: string, batchId: string) {
  const events = await db.batchEvent.findMany({
    where: { companyId, batchId, type: { in: ["PACKAGED", "NOTE_ADDED"] } },
    select: { type: true, metadata: true },
  });
  const legacyProductIds = new Set<string>();
  for (const { type, metadata } of events) {
    if (type !== "PACKAGED" || !metadata || typeof metadata !== "object" || Array.isArray(metadata)) continue;
    if (!("unitVolumeL" in metadata) && typeof metadata.productId === "string" && typeof metadata.units === "number") {
      legacyProductIds.add(metadata.productId);
    }
  }
  const products = legacyProductIds.size > 0 ? await db.product.findMany({
    where: { companyId, id: { in: [...legacyProductIds] } },
    select: { id: true, taxableVolumeL: true },
  }) : [];
  const volumes = new Map(products.map(({ id, taxableVolumeL }) => [id, taxableVolumeL]));
  const unitsByProduct: Record<string, number> = Object.create(null);
  let packagedL = 0;
  let lossL = 0;
  let volumeKnown = true;
  for (const { type, metadata } of events) {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) continue;
    if (metadata.action === "transfer" && typeof metadata.lossL === "number") lossL += metadata.lossL;
    if (type !== "PACKAGED" || typeof metadata.productId !== "string" || typeof metadata.units !== "number") continue;
    const { productId, units } = metadata;
    unitsByProduct[productId] = (unitsByProduct[productId] ?? 0) + units;
    const unitVolume = "unitVolumeL" in metadata ? metadata.unitVolumeL : volumes.get(productId);
    if (typeof unitVolume === "number" && unitVolume > 0) packagedL += unitVolume * units;
    else volumeKnown = false;
  }
  return { unitsByProduct, packagedL, lossL, volumeKnown };
}

export type PackagingVolume = Pick<Awaited<ReturnType<typeof getPackagingProgress>>, "packagedL" | "lossL" | "volumeKnown">;

export function batchVolumeFromRemaining(measuredL: number, progress: PackagingVolume) {
  if (!progress.volumeKnown) return null;
  return measuredL + progress.packagedL + progress.lossL;
}

export function remainingBeer(actualVolume: number | null, progress: PackagingVolume) {
  if (actualVolume === null || !progress.volumeKnown) return null;
  return Math.max(0, actualVolume - progress.packagedL - progress.lossL);
}
