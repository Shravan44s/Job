import { notFound } from "next/navigation";
import { BookOpen, Building2, MessageSquareText } from "lucide-react";
import { z } from "zod";
import type { InterviewPrep } from "@jobpilot/writer";
import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { loadDraft, loadJob } from "@/lib/writing";
import { Badge, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { GroundingNote, NotConfigured } from "@/components/writing/grounding-note";
import { GeneratePrep, PracticeChat } from "./interview-client";

export const metadata = { title: "Interview prep" };

const CATEGORY = { behavioral: "Behavioral", technical: "Technical", role: "Role", company: "Company" } as const;

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await requireUser();
  const [job, draft] = await Promise.all([loadJob(supabase, id), loadDraft<InterviewPrep>(supabase, "interview_prep", id)]);
  if (!job) notFound();
  const prep = draft?.content;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interview prep"
        subtitle={`${job.title} at ${job.company}`}
        actions={<ButtonLink href={`/jobs/${id}`} variant="secondary">Back to job</ButtonLink>}
      />
      {!isWriterConfigured() && <NotConfigured />}

      {!prep ? (
        <EmptyState
          icon={<BookOpen className="size-6" aria-hidden />}
          title="Prepare for this interview"
          body="Claude reads the job description and your profile, then writes likely questions, STAR stories built from your real experience, and a brief on what the company wants."
          action={<GeneratePrep jobId={id} label="Build prep pack" />}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <GroundingNote grounding={draft.grounding} />
            <GeneratePrep jobId={id} label="Rebuild" variant="secondary" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-4">
              <CardTitle className="flex items-center gap-2"><Building2 className="size-4" aria-hidden /> What they want</CardTitle>
              <p className="text-sm">{prep.companyBrief.summary}</p>
              <List title="Their priorities" items={prep.companyBrief.priorities} />
              <List title="Your talking points" items={prep.companyBrief.talkingPoints} />
              <List title="Gaps to address honestly" items={prep.companyBrief.gaps} />
              <List title="Questions to ask them" items={prep.companyBrief.questionsToAsk} />
              <p className="text-xs text-muted">Based only on the job posting. Check the company&apos;s site and recent news too.</p>
            </Card>

            <Card className="space-y-4">
              <CardTitle>Likely questions</CardTitle>
              <ol className="space-y-4">
                {prep.questions.map((q, i) => (
                  <li key={i} className="space-y-1 text-sm">
                    <div className="flex items-start gap-2">
                      <Badge>{CATEGORY[q.category]}</Badge>
                      <p className="font-medium">{q.question}</p>
                    </div>
                    <p className="text-muted"><span className="font-medium text-fg">Why: </span>{q.why}</p>
                    <p className="text-muted"><span className="font-medium text-fg">Tip: </span>{q.tip}</p>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <Card className="space-y-4">
            <CardTitle>Your STAR stories</CardTitle>
            <div className="grid gap-4 md:grid-cols-2">
              {prep.stories.map((s, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-border p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{s.title}</h3>
                    {s.useFor.slice(0, 3).map((u) => <Badge key={u} tone="brand">{u}</Badge>)}
                  </div>
                  <dl className="space-y-1.5">
                    {(["situation", "task", "action", "result"] as const).map((k) => (
                      <div key={k}>
                        <dt className="inline font-medium capitalize">{k}: </dt>
                        <dd className="inline text-muted">{s[k]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      <Card className="space-y-4">
        <CardTitle className="flex items-center gap-2"><MessageSquareText className="size-4" aria-hidden /> Practice interview</CardTitle>
        <p className="text-sm text-muted">A text mock interview for this role. Answer each question and get feedback on structure, specifics and relevance. Nothing here is saved.</p>
        <PracticeChat jobId={id} />
      </Card>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{title}</p>
      <ul className="list-disc space-y-1 pl-4 text-sm">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  );
}
