"use client";
import { useRef, useState, useTransition } from "react";
import { FileUp, Loader2, Sparkles, X } from "lucide-react";
import { mergeImportedProfile, type ProfileInput } from "@jobpilot/core";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { importResume } from "./import-action";

const MAX_BYTES = 4 * 1024 * 1024;

function hasContent(p: ProfileInput) {
  return Boolean(p.summary || p.experience?.length || p.education?.length || p.projects?.length || p.skills?.length);
}

function describe(p: ProfileInput) {
  const count = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);
  return [
    count(p.experience?.length ?? 0, "role", "roles"),
    count(p.education?.length ?? 0, "education entry", "education entries"),
    count(p.projects?.length ?? 0, "project", "projects"),
    count(p.skills?.length ?? 0, "skill", "skills"),
  ].filter(Boolean).join(", ");
}

/**
 * "Import from resume": uploads a PDF/DOCX, gets a draft back from the server and hands it to the editor.
 * When the profile already has content the user chooses to add to it or replace it. Nothing is saved
 * until they press Save profile.
 */
export function ResumeImport({ current, onImport }: { current: () => ProfileInput; onImport: (p: ProfileInput) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProfileInput | null>(null);

  const apply = (next: ProfileInput, mode: "merge" | "replace") => {
    const now = current();
    onImport(mode === "merge" ? mergeImportedProfile(now, next) : { ...next, preferences: now.preferences });
    setDraft(null);
    const found = describe(next);
    setNotice(`${mode === "merge" ? "Added" : "Filled in"} ${found || "your details"} from your resume. Check every field, then save.`);
  };

  const onFile = (file: File | undefined) => {
    setError(null);
    setNotice(null);
    setDraft(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("That file is over 4 MB.");
    const form = new FormData();
    form.set("resume", file);
    start(async () => {
      const res = await importResume(form);
      if (input.current) input.current.value = "";
      if (!res.ok) return setError(res.error);
      if (hasContent(current())) setDraft(res.profile);
      else apply(res.profile, "replace");
    });
  };

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand" aria-hidden /> Import from resume
          </CardTitle>
          <p className="mt-1 text-sm text-muted">
            Upload a PDF or Word file and AI fills in the form below. You review everything before it&apos;s saved; the file isn&apos;t stored.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="sr-only"
          id="resume-upload"
          onChange={(e) => onFile(e.target.files?.[0])}
          disabled={pending}
        />
        <Button type="button" variant="secondary" disabled={pending} onClick={() => input.current?.click()}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileUp className="size-4" aria-hidden />}
          {pending ? "Reading resume…" : "Upload resume"}
        </Button>
      </div>

      <div aria-live="polite" className="text-sm">
        {error && <p className="text-danger">{error}</p>}
        {notice && (
          <p className="flex items-start justify-between gap-2 text-success">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-muted hover:text-fg" aria-label="Dismiss">
              <X className="size-4" aria-hidden />
            </button>
          </p>
        )}
        {draft && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3">
            <span className="mr-auto">Found {describe(draft) || "your details"}. Your profile already has content.</span>
            <Button type="button" size="sm" onClick={() => apply(draft, "merge")}>Add what&apos;s missing</Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => apply(draft, "replace")}>Replace profile</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        )}
      </div>
    </Card>
  );
}
