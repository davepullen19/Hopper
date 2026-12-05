"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import {
  companySchema,
  userSchema,
  setPasswordSchema,
  changePasswordSchema,
} from "@/lib/validations";
import { type ActionResult, toErrorMessage } from "@/lib/action-result";
import {
  getCurrentUser,
  requireAdmin,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";

const NOT_AUTHORISED = "You don't have permission to do that.";

// ---------- Company ----------

export async function saveCompany(
  input: unknown
): Promise<ActionResult<string>> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: NOT_AUTHORISED };
  const parsed = companySchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const company = await prisma.company.update({ where: { id: admin.companyId }, data: parsed.data });
    revalidatePath("/", "layout");
    return { ok: true, data: company.id };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

// ---------- Users ----------

export async function createUser(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: NOT_AUTHORISED };
  const parsed = userSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { name, email, role } = parsed.data;
  if (role === "OWNER" && admin.role !== "OWNER") return { ok: false, error: NOT_AUTHORISED };
  try {
    await prisma.user.create({
      data: { name, email: email.toLowerCase(), role, companyId: admin.companyId },
    });
    revalidatePath("/users");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "A user with that email already exists") };
  }
}

export async function updateUser(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: NOT_AUTHORISED };
  const parsed = userSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { name, email, role } = parsed.data;
  if (role === "OWNER" && admin.role !== "OWNER") return { ok: false, error: NOT_AUTHORISED };
  if (id === admin.id && role !== admin.role) return { ok: false, error: "You cannot change your own role." };
  try {
    await prisma.user.update({
      where: { id, companyId: admin.companyId, ...(admin.role === "OWNER" ? {} : { role: { not: "OWNER" } }) },
      data: { name, email: email.toLowerCase(), role },
    });
    revalidatePath("/users");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e, "A user with that email already exists") };
  }
}

export async function deleteUser(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: NOT_AUTHORISED };
  if (admin.id === id)
    return { ok: false, error: "You can't remove your own account." };
  try {
    await prisma.user.delete({ where: { id, companyId: admin.companyId, ...(admin.role === "OWNER" ? {} : { role: { not: "OWNER" } }) } });
    revalidatePath("/users");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

// ---------- Passwords ----------

/** Admin sets/resets another user's password (lets them sign in). */
export async function setUserPassword(
  userId: string,
  input: unknown
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: NOT_AUTHORISED };
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await prisma.user.update({
      where: { id: userId, companyId: admin.companyId, ...(admin.role === "OWNER" ? {} : { role: { not: "OWNER" } }) },
      data: { passwordHash: await hashPassword(parsed.data.password) },
    });
    revalidatePath("/users");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}

/** A signed-in user changes their own password (verifies the current one). */
export async function changeOwnPassword(input: unknown): Promise<ActionResult> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, error: "You're not signed in." };
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const record = await prisma.user.findUnique({
    where: { id: me.id },
    select: { passwordHash: true },
  });
  if (
    !record?.passwordHash ||
    !(await verifyPassword(parsed.data.currentPassword, record.passwordHash))
  ) {
    return { ok: false, error: "Current password is incorrect." };
  }

  try {
    await prisma.user.update({
      where: { id: me.id },
      data: { passwordHash: await hashPassword(parsed.data.newPassword) },
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toErrorMessage(e) };
  }
}
