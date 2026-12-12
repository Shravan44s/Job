"use client";
import { useActionState, useRef } from "react";
import { ExternalLink, Loader2, Mail, Sparkles, Trash2 } from "lucide-react";
import type { GroundingResult } from "@jobpilot/writer";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PendingButton } from "@/components/pending-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { CopyButton } from "@/components/writing/copy-button";
import { GroundingNote } from "@/components/writing/grounding-note";
import { relativeDate } from "@/lib/format";
import {
  addContact,
  deleteContact,
  draftReferral,
  updateContact,
  type ContactFormState,
  type ReferralDraftState,
} from "../write-actions";

export type ContactRow = {
  id: string;
  name: string;
  role: string | null;
  company: string | null;
  relationship: string;
  email: string | null;
  linkedin_url: string | null;
  notes: string | null;
  status: keyof typeof STATUS;
  draft_channel: string | null;
  draft_subject: string | null;
  draft_message: string | null;
  last_contacted_at: string | null;
};

const RELATIONSHIPS = {
  colleague: "Former colleague",
  alumni: "Alum",
  friend: "Friend",
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  other: "Other",
} as const;

const STATUS = {
  not_contacted: { label: "Not contacted", tone: "neutral" },
  drafted: { label: "Drafted", tone: "brand" },
  sent: { label: "Sent", tone: "warning" },
  replied: { label: "Replied", tone: "brand" },
  referred: { label: "Referred", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
} as const;

const CHANNELS = { linkedin_message: "LinkedIn message", linkedin_note: "LinkedIn connection note", email: "Email" } as const;

export function AddContactForm({ jobId, defaultCompany }: { jobId: string; defaultCompany: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState<ContactFormState, FormData>(async (prev, form) => {
    const res = await addContact(jobId, prev, form);
    if (res.ok) formRef.current?.reset();
    return res;
  }, {});
  return (
    <form ref={formRef} action={action} className="space-y-3">
      <Field label="Name"><Input name="name" required maxLength={200} /></Field>
      <Field label="Relationship">
        <Select name="relationship" defaultValue="colleague">
          {Object.entries(RELATIONSHIPS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Their role"><Input name="role" maxLength={200} /></Field>
        <Field label="Company"><Input name="company" maxLength={200} defaultValue={defaultCompany} /></Field>
      </div>
      <Field label="Email (optional)"><Input name="email" type="email" maxLength={254} /></Field>
      <Field label="LinkedIn URL (optional)"><Input name="linkedin_url" type="url" maxLength={500} placeholder="https://linkedin.com/in/…" /></Field>
      <Field label="How you know them (optional)" hint="Shared projects, college, how you met. Used in the message.">
        <Textarea name="notes" maxLength={2000} rows={3} />
      </Field>
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      <PendingButton className="w-full">Add contact</PendingButton>
    </form>
  );
}

export function ContactCard({ contact: c }: { contact: ContactRow }) {
  const [draft, draftAction, drafting] = useActionState<ReferralDraftState, FormData>(draftReferral.bind(null, c.id), {});
  // The saved row is the source of truth: drafting writes it, and so do the user's edits.
  const message = c.draft_message ?? draft.message ?? "";
  const subject = c.draft_subject ?? draft.subject ?? "";
  const showGrounding = draft.message !== undefined && draft.message === c.draft_message;
  const status = STATUS[c.status];

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{c.name}</h3>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="text-sm text-muted">
            {[c.role, c.company].filter(Boolean).join(" at ")}
            {c.role || c.company ? " · " : ""}
            {RELATIONSHIPS[c.relationship as keyof typeof RELATIONSHIPS] ?? c.relationship}
            {c.last_contacted_at ? ` · contacted ${relativeDate(c.last_contacted_at)}` : ""}
          </p>
        </div>
        <div className="flex gap-1">
          {c.linkedin_url && (
            <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" className="grid size-8 place-items-center rounded-xl text-muted hover:bg-fg/5" aria-label="Open LinkedIn profile">
              <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
          {c.email && message && (
            <a
              href={`mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}
              className="grid size-8 place-items-center rounded-xl text-muted hover:bg-fg/5"
              aria-label="Open in your email app"
            >
              <Mail className="size-4" aria-hidden />
            </a>
          )}
          <form action={deleteContact.bind(null, c.id)}>
            <ConfirmSubmit variant="ghost" size="sm" className="text-danger" message={`Delete ${c.name}?`} aria-label="Delete contact">
              <Trash2 className="size-4" aria-hidden />
            </ConfirmSubmit>
          </form>
        </div>
      </div>

      <form action={draftAction} className="flex flex-wrap items-end gap-2">
        <Field label="Channel" className="min-w-48 flex-1">
          <Select name="channel" defaultValue={c.draft_channel ?? (c.email ? "email" : "linkedin_message")}>
            {Object.entries(CHANNELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Button type="submit" variant="secondary" disabled={drafting}>
          {drafting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {message ? "Redraft request" : "Draft referral request"}
        </Button>
      </form>
      {draft.error && <p className="text-sm text-danger" role="alert">{draft.error}</p>}

      <form action={updateContact.bind(null, c.id)} className="space-y-3" key={`${message}|${subject}`}>
        {message && (
          <>
            {subject && <Field label="Subject"><Input name="draft_subject" defaultValue={subject} maxLength={200} /></Field>}
            <Field label="Message">
              <Textarea name="draft_message" defaultValue={message} rows={8} maxLength={5000} />
            </Field>
            {showGrounding && <GroundingNote grounding={draft.grounding as GroundingResult | undefined} />}
          </>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Outreach status" className="min-w-40">
            <Select name="status" defaultValue={c.status}>
              {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
            </Select>
          </Field>
          <PendingButton variant="secondary">Save</PendingButton>
          {message && <CopyButton text={subject ? `Subject: ${subject}\n\n${message}` : message} size="md" />}
        </div>
        {message && <p className="text-xs text-muted">JobPilot never sends this for you. Copy it, send it yourself, then set the status to Sent.</p>}
      </form>
    </Card>
  );
}
