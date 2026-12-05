"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { Lead } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";

export function LeadForm({ action, label, children }: {
  action: (state: string, data: FormData) => Promise<string>;
  label: string;
  children: ReactNode;
}) {
  const [error, submit, pending] = useActionState(action, "");
  return (
    <form action={submit} className="space-y-4">
      {children}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>{label}</Button>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span>{children}</label>;
}

export function LeadFields({ lead, owners }: {
  lead?: Lead;
  owners: { id: string; name: string }[];
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Venue"><Input name="name" defaultValue={lead?.name} required /></Field>
        <Field label="Contact name"><Input name="contactName" defaultValue={lead?.contactName ?? ""} /></Field>
        <Field label="Contact email"><Input name="email" type="email" defaultValue={lead?.email ?? ""} /></Field>
        <Field label="Venue email"><Input name="organisationEmail" type="email" defaultValue={lead?.organisationEmail ?? ""} /></Field>
        <Field label="Phone"><Input name="phone" type="tel" defaultValue={lead?.phone ?? ""} /></Field>
        <Field label="Address"><Input name="address" defaultValue={lead?.address ?? ""} /></Field>
        <Field label="Preferred contact time"><Input name="preferredContactTime" defaultValue={lead?.preferredContactTime ?? ""} /></Field>
        <Field label="Owner">
          <select name="ownerId" defaultValue={lead?.ownerId ?? ""} className={selectClass}>
            <option value="">Unassigned</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
        </Field>
      </div>
      <Field label="General notes"><Textarea name="notes" defaultValue={lead?.notes ?? ""} /></Field>
    </>
  );
}

export function FollowUpFields({ existingAction, existingDate, allowSchedule, forActivity }: {
  existingAction: string;
  existingDate: string;
  allowSchedule: boolean;
  forActivity: boolean;
}) {
  const [mode, setMode] = useState(forActivity || !allowSchedule ? "keep" : "schedule");
  if (!allowSchedule) return <input type="hidden" name="followUp" value="keep" />;
  return (
    <>
      {(forActivity || existingAction) ? (
        <Field label="Follow-up">
          <select name="followUp" className={selectClass} value={mode} onChange={(event) => setMode(event.target.value)}>
            {forActivity && <option value="keep">Leave follow-up as is</option>}
            <option value="schedule">{existingAction ? "Set or replace next action" : "Set next action"}</option>
            {existingAction && <option value="clear">Clear current follow-up</option>}
          </select>
        </Field>
      ) : <input type="hidden" name="followUp" value="schedule" />}
      {mode === "schedule" && (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Next action"><Input name="nextAction" defaultValue={existingAction} maxLength={280} required /></Field>
          <Field label="Due date"><Input name="nextDueDate" type="date" defaultValue={existingDate} required /></Field>
        </div>
      )}
    </>
  );
}
