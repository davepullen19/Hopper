import { Prisma, type Batch } from "@prisma/client";
import { prisma } from "@/lib/db";

export const RECENT_COMPLETED_BATCHES = 5;

export type ClosedBatch = Pick<Batch, "id" | "code" | "name" | "status" | "brewDate" | "vessel" | "plannedVolume" | "actualVolume"> & {
  recipe: { name: string } | null;
  closedAt: Date;
};

export function listClosedBatches(companyId: string, options: {
  limit: number;
  offset?: number;
  completedOnly?: boolean;
  search?: string;
}) {
  const pattern = "%" + (options.search ?? "").replace(/[\\%_]/g, "\\$&") + "%";
  // Use the recorded closing event so later edits don't move a batch to the top.
  // Older batches may only have a packaging or update timestamp.
  return prisma.$queryRaw<(Omit<ClosedBatch, "recipe"> & { recipeName: string | null })[]>`
    SELECT b."id", b."code", b."name", b."status", b."brewDate", b."vessel", b."plannedVolume", b."actualVolume",
      r."name" AS "recipeName",
      COALESCE(closure."createdAt", b."emptiedAt",
        CASE WHEN b."status" = 'COMPLETE' THEN b."packageDate" END, b."updatedAt") AS "closedAt"
    FROM "Batch" b
    LEFT JOIN "Recipe" r ON r."id" = b."recipeId" AND r."companyId" = b."companyId"
    LEFT JOIN LATERAL (
      SELECT e."createdAt" FROM "BatchEvent" e
      WHERE e."companyId" = b."companyId" AND e."batchId" = b."id"
        AND (
          (b."status" = 'COMPLETE' AND (
            e."metadata"->>'to' = 'COMPLETE'
            OR e."metadata"->>'action' = 'empty'
          ))
          OR (b."status" = 'DUMPED' AND e."type" = 'DUMPED')
        )
      ORDER BY e."createdAt" DESC, e."id" DESC LIMIT 1
    ) closure ON TRUE
    WHERE b."companyId" = ${companyId}
      AND b."status" IN (${options.completedOnly ? Prisma.sql`'COMPLETE'` : Prisma.sql`'COMPLETE', 'DUMPED'`})
      AND (b."name" ILIKE ${pattern} OR b."code" ILIKE ${pattern} OR r."name" ILIKE ${pattern})
    ORDER BY "closedAt" DESC, b."id" DESC
    LIMIT ${options.limit} OFFSET ${options.offset ?? 0}
  `.then((rows) => rows.map(({ recipeName, ...row }) => ({ ...row, recipe: recipeName === null ? null : { name: recipeName } })));
}
