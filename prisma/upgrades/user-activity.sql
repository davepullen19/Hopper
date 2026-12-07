BEGIN;

CREATE TABLE IF NOT EXISTS "UserActivity" (
  "id" TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL,
  "actorName" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "subject" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "UserActivity_companyId_actorId_createdAt_id_idx"
  ON "UserActivity"("companyId", "actorId", "createdAt", "id");
CREATE INDEX IF NOT EXISTS "UserActivity_companyId_createdAt_id_idx"
  ON "UserActivity"("companyId", "createdAt", "id");

COMMIT;
