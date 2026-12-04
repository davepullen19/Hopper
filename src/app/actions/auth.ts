"use server";

import { redirect } from "next/navigation";
import { signInSchema } from "@/lib/validations";
import { type ActionResult } from "@/lib/action-result";
import {
  authenticateCredentials,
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

  await setSessionCookie(user.id);
  return { ok: true };
}

export async function signOut() {
  await clearSessionCookie();
  redirect("/sign-in");
}
