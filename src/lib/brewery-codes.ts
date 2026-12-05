import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

type CodeKind = "batch" | "tank";

export class MissingCodeError extends Error {
  constructor(kind: CodeKind) {
    super(`Enter a ${kind} code or set a ${kind} prefix in Settings → Code prefixes.`);
  }
}

export function getCodeSettings(companyId: string, db: Prisma.TransactionClient = prisma) {
  return db.breweryCodeSettings.findUnique({ where: { companyId } });
}

function formatCode(prefix: string, number: number) {
  return `${prefix}-${String(number).padStart(3, "0")}`;
}

async function codeExists(db: Prisma.TransactionClient, companyId: string, kind: CodeKind, code: string) {
  const query = { where: { companyId, code: { equals: code, mode: "insensitive" as const } }, select: { code: true } };
  return kind === "batch" ? db.batch.findFirst(query) : db.tank.findFirst(query);
}

export async function previewCode(companyId: string, kind: CodeKind, prefix: string) {
  const sequence = await prisma.breweryCodeSequence.findUnique({ where: { companyId_key: { companyId, key: `${kind}:${prefix}` } } });
  let number = (sequence?.lastNumber ?? 0) + 1;
  while (await codeExists(prisma, companyId, kind, formatCode(prefix, number))) number++;
  return formatCode(prefix, number);
}

export async function allocateCode(db: Prisma.TransactionClient, companyId: string, kind: CodeKind) {
  const settings = await getCodeSettings(companyId, db);
  const prefix = kind === "batch" ? settings?.batchPrefix : settings?.tankPrefix;
  if (!prefix) throw new MissingCodeError(kind);

  const key = `${kind}:${prefix}`;
  for (;;) {
    const sequence = await db.breweryCodeSequence.upsert({
      where: { companyId_key: { companyId, key } },
      create: { companyId, key, lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const code = formatCode(prefix, sequence.lastNumber);
    if (!(await codeExists(db, companyId, kind, code))) return code;
  }
}

export async function previewBatchCode(companyId: string) {
  const settings = await getCodeSettings(companyId);
  return settings?.batchPrefix ? previewCode(companyId, "batch", settings.batchPrefix) : null;
}
