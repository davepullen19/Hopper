"use client";

import { useState, type FormEvent } from "react";
import { registerBrewery } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function BreweryRegistrationForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const data = new FormData(event.currentTarget);
    setPending(true);
    try {
      const result = await registerBrewery(Object.fromEntries(data));
      if (result.ok) {
        window.location.assign("/");
      } else {
        setError(result.error);
      }
    } catch {
      setError("Could not create the brewery. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset className="space-y-4" disabled={pending}>
        <label className="grid gap-1 text-sm font-medium">
          Brewery name
          <Input name="companyName" autoComplete="organization" maxLength={100} required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Your name
          <Input name="name" autoComplete="name" maxLength={100} required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Email
          <Input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Password
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create brewery"}</Button>
    </form>
  );
}
