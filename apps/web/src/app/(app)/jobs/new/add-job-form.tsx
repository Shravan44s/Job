"use client";
import { useActionState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { addJob, type AddJobState } from "../actions";

export function AddJobForm() {
  const [state, action, pending] = useActionState<AddJobState, FormData>(addJob, {});
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Job title" error={err.title}>
          <Input name="title" required maxLength={200} placeholder="Senior Frontend Engineer" />
        </Field>
        <Field label="Company" error={err.company}>
          <Input name="company" required maxLength={200} placeholder="Acme" />
        </Field>
        <Field label="Location" error={err.location}>
          <Input name="location" maxLength={200} placeholder="Bengaluru / Remote" />
        </Field>
        <Field label="Job link" hint="LinkedIn, Naukri, Greenhouse, Lever, company site…" error={err.applyUrl}>
          <Input name="applyUrl" type="url" inputMode="url" maxLength={2000} placeholder="https://…" />
        </Field>
        <Field label="Apply by email (optional)" hint="If the posting asks you to email HR" error={err.applyEmail} className="sm:col-span-2">
          <Input name="applyEmail" type="email" maxLength={254} placeholder="careers@acme.com" />
        </Field>
      </div>
      <Field label="Job description" hint="Paste the full description, including requirements." error={err.description}>
        <Textarea name="description" required minLength={30} maxLength={50000} rows={14} placeholder="About the role…" />
      </Field>
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
        {pending ? "Tailoring…" : "Save & tailor resume"}
      </Button>
    </form>
  );
}
