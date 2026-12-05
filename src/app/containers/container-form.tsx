"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function ContainerForm({ action, label, children }: {
  action: (state: string, form: FormData) => Promise<string>;
  label: string;
  children: ReactNode;
}) {
  const [error, submit, pending] = useActionState(action, "");
  return (
    <form action={submit} className="flex flex-wrap items-end gap-3">
      {children}
      <Button type="submit" disabled={pending}>{label}</Button>
      {error && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
    </form>
  );
}
