"use server";

import { logUserActivity } from "@/lib/user-activity";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { signInSchema, signUpSchema } from "@/lib/validations";
import { type ActionResult } from "@/lib/action-result";
import {
  authenticateCredentials,
  hashPassword,
  setSessionCookie,
  clearSessionCookie,
} from "@/lib/auth";

export async function signIn(input: unknown): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { email, password } = parsed.data;
  const user = await authenticateCredentials(email, password);
  if (!user) {
    return { ok: false, error: "Invalid email or password" };
  }

  await logUserActivity(prisma, user, "Signed in on web");
  await setSessionCookie(user.id);
  return { ok: true };
}

export async function registerBrewery(input: unknown): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const { companyName, name, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();
  try {
    const passwordHash = await hashPassword(password);
    const company = await prisma.company.create({
      data: {
        name: companyName,
        email: normalizedEmail,
        users: { create: { name, email: normalizedEmail, role: "OWNER", passwordHash } },
      },
      select: { users: { select: { id: true } } },
    });
    await setSessionCookie(company.users[0].id);
    return { ok: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "This email already has a Hopper account. Sign in to continue." };
    }
    throw error;
  }
}

export async function signOut() {
  await clearSessionCookie();
  redirect("/sign-in");
}
