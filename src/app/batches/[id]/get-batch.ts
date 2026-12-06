import { cache } from "react";
import { notFound } from "next/navigation";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const getBatch = cache(async (id: string) => {
  const { companyId } = await requireWebUser();
  const batch = await prisma.batch.findUnique({
    where: { companyId, id },
    include: { recipe: { select: { name: true } }, product: { select: { name: true } } },
  });
  if (!batch) notFound();
  return { batch, companyId };
});
