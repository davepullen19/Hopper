import type { Prisma } from "@prisma/client";

export type ActivityActor = { id: string; name: string; companyId: string };

export function logUserActivity(
  db: Prisma.TransactionClient,
  actor: ActivityActor,
  action: string,
  subject?: string,
) {
  return db.userActivity.create({
    data: { companyId: actor.companyId, actorId: actor.id, actorName: actor.name, action, subject },
    select: { id: true },
  });
}

export function logBatchActivity(
  db: Prisma.TransactionClient,
  actor: ActivityActor,
  batch: { id: string; code: string },
  action: string,
) {
  return logUserActivity(db, actor, action, batch.code);
}
