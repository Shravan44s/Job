"use client";
import { useActionState, useEffect, useRef } from "react";
import { CalendarPlus, Loader2 } from "lucide-react";
import { INTERVIEW_KINDS } from "@jobpilot/core";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { LocalDateTimeInput } from "@/components/local-datetime-input";
import { scheduleInterview, type ScheduleState } from "./actions";

const KIND_LABEL: Record<(typeof INTERVIEW_KINDS)[number], string> = {
  phone: "Phone",
  video: "Video call",
  onsite: "Onsite",
  technical: "Technical",
  hr: "HR",
  other: "Other",
};

export function ScheduleForm({
  applications,
  defaultApplication,
}: {
  applications: { id: string; label: string }[];
  defaultApplication?: string;
}) {
  const [state, action, pending] = useActionState<ScheduleState, FormData>(scheduleInterview, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-4">
      <Field label="Application">
        <Select name="applicationId" required defaultValue={defaultApplication ?? ""}>
          <option value="" disabled>Choose a job…</option>
          {applications.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Round">
          <Input name="round" required maxLength={100} placeholder="Technical round 1" />
        </Field>
        <Field label="Type">
          <Select name="kind" defaultValue="video">
            {INTERVIEW_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        <Field label="Date and time">
          <LocalDateTimeInput name="startsAt" required />
        </Field>
        <Field label="Length (minutes)">
          <Input name="durationMinutes" type="number" min={5} max={600} step={5} defaultValue={60} />
        </Field>
      </div>
      <Field label="Location or meeting link (optional)">
        <Input name="location" maxLength={500} placeholder="https://meet.google.com/… or office address" />
      </Field>
      <Field label="Notes (optional)" hint="Interviewer names, topics to prepare, questions to ask.">
        <Textarea name="notes" maxLength={5000} rows={3} />
      </Field>
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      {state.ok && <p className="text-sm text-success" role="status">Interview scheduled.</p>}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CalendarPlus className="size-4" aria-hidden />}
        Schedule interview
      </Button>
    </form>
  );
}
