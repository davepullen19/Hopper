import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { BreweryRegistrationForm } from "./registration-form";

export default async function SignUpPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted p-4">
      <div className="w-full max-w-sm space-y-5 rounded-lg border bg-card p-6">
        <h1 className="text-2xl font-semibold">Set up a new brewery</h1>
        <BreweryRegistrationForm />
        <Link href="/sign-in" className="text-sm underline">Back to sign in</Link>
      </div>
    </main>
  );
}
