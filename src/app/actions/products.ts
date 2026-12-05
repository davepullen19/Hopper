"use server";

import { revalidatePath } from "next/cache";
import { requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { productSchema } from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";

function revalidateProducts() {
  revalidatePath("/products");
  revalidatePath("/");
}

export async function createProduct(input: unknown): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = productSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await prisma.product.create({ data: { ...parsed.data, companyId } });
    revalidateProducts();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "SKU must be unique") };
  }
}

export async function updateProduct(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  const parsed = productSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await prisma.product.update({ where: { companyId, id }, data: parsed.data });
    revalidateProducts();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "SKU must be unique") };
  }
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const { companyId } = await requireWebUser();
  try {
    await prisma.product.delete({ where: { companyId, id } });
    revalidateProducts();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}
