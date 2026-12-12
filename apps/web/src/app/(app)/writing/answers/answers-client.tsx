"use client";
import { useActionState, useState } from "react";
import { Loader2, Pencil, Save, Sparkles, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PendingButton } from "@/components/pending-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { CopyButton } from "@/components/writing/copy-button";
import { GroundingNote } from "@/components/writing/grounding-note";
import { relativeDate } from "@/lib/format";
import { deleteAnswer, draftAnswer, saveAnswer, type AnswerDraftState, type SaveAnswerState } from "../actions";

export type AnswerRow = { id: string; question: string; answer: string; tags: string[]; updated_at: string };

export function AnswerDrafter({ jobs }: { jobs: { id: string; title: string; company: string }[] }) {
  const [draft, draftAction, drafting] = useActionState<AnswerDraftState, FormData>(draftAnswer, {});
  return (
    <div className="space-y-5">
      <form action={draftAction} className="space-y-3">
        <Field label="Question">
          <Textarea name="question" required minLength={3} maxLength={1000} rows={3} defaultValue={draft.question} placeholder="Why do you want to work here?" />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="For a job (optional)">
            <Select name="jobId" defaultValue="">
              <option value="">Any job</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title} at {j.company}</option>)}
            </Select>
          </Field>
          <Field label="Max words">
            <Input name="maxWords" type="number" min={10} max={500} defaultValue={150} className="w-24" />
          </Field>
        </div>
        {draft.error && <p className="text-sm text-danger" role="alert">{draft.error}</p>}
        <Button type="submit" disabled={drafting} className="w-full">
          {drafting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {drafting ? "Drafting…" : "Draft answer"}
        </Button>
      </form>
      {draft.answer !== undefined && (
        <AnswerForm key={draft.answer} question={draft.question ?? ""} answer={draft.answer} submitLabel="Save to bank">
          {draft.needsInput && draft.needsInput.length > 0 && (
            <p className="text-sm text-warning">Fill in the [brackets] before saving: {draft.needsInput.join(", ")}.</p>
          )}
          <GroundingNote grounding={draft.grounding} />
        </AnswerForm>
      )}
    </div>
  );
}

function AnswerForm({
  id,
  question,
  answer,
  tags = [],
  submitLabel,
  onSaved,
  children,
}: {
  id?: string;
  question: string;
  answer: string;
  tags?: string[];
  submitLabel: string;
  onSaved?: () => void;
  children?: React.ReactNode;
}) {
  const [text, setText] = useState(answer);
  const [state, action] = useActionState<SaveAnswerState, FormData>(async (prev, form) => {
    const res = await saveAnswer(prev, form);
    if (res.ok) onSaved?.();
    return res;
  }, {});
  return (
    <form action={action} className="space-y-3">
      {id && <input type="hidden" name="id" value={id} />}
      {id ? (
        <Field label="Question"><Textarea name="question" defaultValue={question} required maxLength={1000} rows={2} /></Field>
      ) : (
        <input type="hidden" name="question" value={question} />
      )}
      <Field label="Answer">
        <Textarea name="answer" value={text} onChange={(e) => setText(e.target.value)} required maxLength={5000} rows={6} />
      </Field>
      <Field label="Tags (optional)" hint="Comma separated, such as salary, visa, motivation">
        <Input name="tags" defaultValue={tags.join(", ")} maxLength={300} />
      </Field>
      {children}
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      {state.ok && !id && <p className="text-sm text-success" role="status">Saved to your bank.</p>}
      <div className="flex gap-2">
        <PendingButton variant="secondary" size="sm" disabled={/\[[^\]]+\]/.test(text)}>
          <Save className="size-3.5" aria-hidden /> {submitLabel}
        </PendingButton>
        <CopyButton text={text} />
      </div>
    </form>
  );
}

export function SavedAnswer({ row }: { row: AnswerRow }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card className="space-y-3">
      {editing ? (
        <AnswerForm id={row.id} question={row.question} answer={row.answer} tags={row.tags} submitLabel="Save" onSaved={() => setEditing(false)} />
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-medium">{row.question}</h3>
            <span className="shrink-0 text-xs text-muted">{relativeDate(row.updated_at)}</span>
          </div>
          <p className="whitespace-pre-wrap text-sm text-muted">{row.answer}</p>
          {row.tags.length > 0 && <div className="flex flex-wrap gap-1.5">{row.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
          <div className="flex gap-2">
            <CopyButton text={row.answer} />
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil className="size-3.5" aria-hidden /> Edit</Button>
            <form action={deleteAnswer.bind(null, row.id)}>
              <ConfirmSubmit variant="ghost" size="sm" className="text-danger" message="Delete this answer?">
                <Trash2 className="size-3.5" aria-hidden /> Delete
              </ConfirmSubmit>
            </form>
          </div>
        </>
      )}
    </Card>
  );
}
