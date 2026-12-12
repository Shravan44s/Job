import { notFound } from "next/navigation";
import { z } from "zod";
import type { GroundingResult } from "@jobpilot/writer";
import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { loadDraft, loadJob } from "@/lib/writing";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { NotConfigured } from "@/components/writing/grounding-note";
import { CoverLetterEditor } from "./cover-letter-editor";

export const metadata = { title: "Cover letter" };

export default async function CoverLetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await requireUser();
  const [job, draft] = await Promise.all([
    loadJob(supabase, id),
    loadDraft<{ letter: string; notes?: string }>(supabase, "cover_letter", id),
  ]);
  if (!job) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cover letter"
        subtitle={`${job.title} at ${job.company}`}
        actions={<ButtonLink href={`/jobs/${id}`} variant="secondary">Back to job</ButtonLink>}
      />
      {!isWriterConfigured() && <NotConfigured />}
      <CoverLetterEditor
        jobId={id}
        initialLetter={draft?.content.letter ?? ""}
        initialNotes={draft?.content.notes ?? ""}
        initialGrounding={(draft?.grounding as GroundingResult | null) ?? undefined}
      />
    </div>
  );
}
