"use client";
import { useActionState, useState } from "react";
import { Loader2, Save, Sparkles } from "lucide-react";
import type { GroundingResult } from "@jobpilot/writer";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { CopyButton } from "@/components/writing/copy-button";
import { GroundingNote } from "@/components/writing/grounding-note";
import { generateCoverLetter, saveCoverLetter, type CoverLetterState } from "../write-actions";

export function CoverLetterEditor({
  jobId,
  initialLetter,
  initialNotes,
  initialGrounding,
}: {
  jobId: string;
  initialLetter: string;
  initialNotes: string;
  initialGrounding?: GroundingResult;
}) {
  const [gen, genAction, generating] = useActionState<CoverLetterState, FormData>(generateCoverLetter.bind(null, jobId), {});
  const hasLetter = Boolean(gen.letter ?? initialLetter);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
      <Card>
        <form action={genAction} className="space-y-4">
          <CardTitle>Write with Claude</CardTitle>
          <Field label="Tone">
            <Select name="tone" defaultValue="warm">
              <option value="warm">Warm</option>
              <option value="formal">Formal</option>
              <option value="concise">Concise</option>
            </Select>
          </Field>
          <Field label="Anything to mention? (optional)" hint="Why this company, a referral, relocation. Facts here may be used.">
            <Textarea name="notes" maxLength={2000} rows={5} defaultValue={initialNotes} />
          </Field>
          {gen.error && <p className="text-sm text-danger" role="alert">{gen.error}</p>}
          <Button type="submit" disabled={generating} className="w-full">
            {generating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {generating ? "Writing…" : hasLetter ? "Rewrite" : "Write cover letter"}
          </Button>
          <p className="text-xs text-muted">Uses only facts from your profile. Any number or skill that isn&apos;t there gets flagged.</p>
        </form>
      </Card>

      <LetterBody
        key={gen.letter ?? "initial"}
        jobId={jobId}
        initialLetter={gen.letter ?? initialLetter}
        initialGrounding={gen.letter ? gen.grounding : initialGrounding}
      />
    </div>
  );
}

/** Remounted (via key) whenever a new draft arrives, so local edits start from it. */
function LetterBody({ jobId, initialLetter, initialGrounding }: { jobId: string; initialLetter: string; initialGrounding?: GroundingResult }) {
  const [save, saveAction, saving] = useActionState<CoverLetterState, FormData>(saveCoverLetter.bind(null, jobId), {});
  const [letter, setLetter] = useState(initialLetter);
  const [editedSinceSave, setEdited] = useState(false);
  const grounding = editedSinceSave ? undefined : save.saved ? save.grounding : initialGrounding;
  const words = letter.trim() ? letter.trim().split(/\s+/).length : 0;

  return (
    <Card className="space-y-4">
      <form action={(form) => { setEdited(false); saveAction(form); }} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Your letter</CardTitle>
          <span className="text-xs text-muted">{words} words</span>
        </div>
        <Textarea
          name="letter"
          rows={20}
          maxLength={6000}
          value={letter}
          onChange={(e) => {
            setLetter(e.target.value);
            setEdited(true);
          }}
          placeholder="Your cover letter will appear here. You can edit it before saving."
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" size="sm" disabled={saving || !letter.trim()}>
            {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Save className="size-3.5" aria-hidden />}
            Save edits
          </Button>
          <CopyButton text={letter} />
        </div>
        {save.error && <p className="text-sm text-danger" role="alert">{save.error}</p>}
      </form>
      <GroundingNote grounding={grounding} />
    </Card>
  );
}
