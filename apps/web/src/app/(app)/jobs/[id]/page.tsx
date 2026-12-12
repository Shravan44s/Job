import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowRight, BookOpen, CheckCircle2, EyeOff, ExternalLink, FileText, HandCoins, RefreshCw, Send, ShieldCheck, Sparkles, Trash2, Undo2, Users, XCircle } from "lucide-react";
import { formatSalaryRange, type ApplicationStatus, type JobSource, type ResumeContent } from "@jobpilot/core";
import type { AtsResult, ValidationResult } from "@jobpilot/ats";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ScoreRing } from "@/components/score-ring";
import { ResumeView } from "@/components/resume-view";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { PendingButton } from "@/components/pending-button";
import { first, SOURCE_LABEL, STATUS_META } from "@/lib/format";
import type { AiReport, TailorEngine } from "@/lib/pipeline";
import { GhostCheck } from "@/components/ghost-check";
import { ghostCheck, roleKey, salaryOf, type IntakeRow } from "@/lib/intake";
import { deleteJob, queueForReview, retailor, setSkipped } from "../actions";

type JobRow = IntakeRow & {
  id: string;
  company: string;
  title: string;
  location: string | null;
  source: JobSource;
  description: string;
  apply_url: string | null;
  apply_email: string | null;
  resumes: { content: ResumeContent; ats_score: number; base_score: number; ats_report: AtsResult; validation: ValidationResult; tailor_engine: TailorEngine; ai_report: AiReport | null; updated_at: string }[];
  applications: { status: ApplicationStatus }[];
  offers: { id: string }[];
};

const BREAKDOWN_LABELS: Record<keyof AtsResult["breakdown"], string> = {
  mustHave: "Required skills",
  niceToHave: "Nice-to-have skills",
  keywords: "JD keywords",
  sections: "Standard sections",
  formatting: "ATS-safe formatting",
};

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireUser();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, company, title, location, source, description, apply_url, apply_email, parsed, posted_at, salary_min, salary_max, salary_currency, salary_period, skipped_at, resumes(content, ats_score, base_score, ats_report, validation, tailor_engine, ai_report, updated_at), applications(status), offers(id)")
    .eq("id", id)
    .maybeSingle<JobRow>();
  if (!job) notFound();

  const { data: sameCompany } = await supabase.from("jobs").select("id, company, title").eq("company", job.company).neq("id", job.id).limit(50);
  const ghost = ghostCheck(job, (sameCompany ?? []).filter((o) => roleKey(o) === roleKey(job)).length);
  const pay = formatSalaryRange(salaryOf(job));
  const hasOffer = (job.offers ?? []).length > 0;

  const resume = first(job.resumes);
  const status = first(job.applications)?.status ?? "discovered";
  const report = resume?.ats_report;
  const canQueue = status === "discovered" || status === "tailored";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_META[status].tone}>{STATUS_META[status].label}</Badge>
            <Badge>{SOURCE_LABEL[job.source]}</Badge>
            {pay && <Badge tone="brand">{pay}</Badge>}
            {job.skipped_at && <Badge>Skipped</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{job.title}</h1>
          <p className="text-muted">{job.company}{job.location ? ` · ${job.location}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {job.apply_url && (
            <ButtonLink href={job.apply_url} target="_blank" rel="noopener noreferrer" variant="secondary">
              <ExternalLink className="size-4" aria-hidden /> Posting
            </ButtonLink>
          )}
          {canQueue && (
            <form action={setSkipped.bind(null, job.id, !job.skipped_at)}>
              <PendingButton variant="secondary">
                {job.skipped_at ? <><Undo2 className="size-4" aria-hidden /> Unskip</> : <><EyeOff className="size-4" aria-hidden /> Skip</>}
              </PendingButton>
            </form>
          )}
          {(hasOffer || status === "offer" || status === "interview") && (
            <ButtonLink href={`/offers?job=${job.id}`} variant="secondary">
              <HandCoins className="size-4" aria-hidden /> {hasOffer ? "Compare offer" : "Add offer"}
            </ButtonLink>
          )}
          {canQueue && resume && (
            <form action={queueForReview.bind(null, job.id)}>
              <PendingButton><Send className="size-4" aria-hidden /> Add to review queue</PendingButton>
            </form>
          )}
        </div>
      </div>

      <GhostCheck report={ghost} />

      {!resume ? (
        <Card className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">No tailored resume yet. Complete your profile, then tailor for this job.</p>
          <div className="flex gap-2">
            <ButtonLink href="/profile" variant="secondary">Complete profile</ButtonLink>
            <form action={retailor.bind(null, job.id)}><PendingButton>Tailor now</PendingButton></form>
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
          <div className="space-y-6">
            <Card>
              <CardTitle>ATS match</CardTitle>
              <div className="mt-4 flex items-center justify-around">
                <ScoreRing score={resume.base_score} size={84} label="Before" />
                <ArrowRight className="size-5 text-muted" aria-hidden />
                <ScoreRing score={resume.ats_score} size={112} label="Tailored" />
              </div>
              {report && (
                <dl className="mt-6 space-y-3">
                  {(Object.keys(BREAKDOWN_LABELS) as (keyof AtsResult["breakdown"])[]).map((k) => (
                    <div key={k}>
                      <div className="mb-1 flex justify-between text-xs">
                        <dt className="text-muted">{BREAKDOWN_LABELS[k]}</dt>
                        <dd className="tabular-nums">{report.breakdown[k]}%</dd>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-fg/8">
                        <div className="h-full rounded-full bg-brand-solid" style={{ width: `${report.breakdown[k]}%` }} />
                      </div>
                    </div>
                  ))}
                </dl>
              )}
              <form action={retailor.bind(null, job.id)} className="mt-5">
                <PendingButton variant="secondary" size="sm" className="w-full">
                  <RefreshCw className="size-3.5" aria-hidden /> Re-tailor with latest profile
                </PendingButton>
              </form>
            </Card>

            {report && (
              <Card className="space-y-4">
                <CardTitle>Skills</CardTitle>
                {report.matchedSkills.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs text-muted">Matched</p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.matchedSkills.map((s) => <Badge key={s} tone="success"><CheckCircle2 className="size-3" aria-hidden />{s}</Badge>)}
                    </div>
                  </div>
                )}
                {report.missingMustHave.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs text-muted">Missing (required)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.missingMustHave.map((s) => <Badge key={s} tone="danger"><XCircle className="size-3" aria-hidden />{s}</Badge>)}
                    </div>
                  </div>
                )}
                {report.missingNiceToHave.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs text-muted">Missing (nice to have)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.missingNiceToHave.map((s) => <Badge key={s} tone="warning">{s}</Badge>)}
                    </div>
                  </div>
                )}
                {report.missingMustHave.length > 0 && (
                  <p className="text-xs text-muted">
                    If you genuinely have these skills, add them to your <Link href="/profile" className="underline">profile</Link> and re-tailor. We never add skills you haven&apos;t listed.
                  </p>
                )}
              </Card>
            )}

            {report && report.warnings.length > 0 && (
              <Card>
                <CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden /> Suggestions</CardTitle>
                <ul className="mt-3 space-y-2 text-sm">
                  {report.warnings.map((w) => <li key={w} className="flex gap-2"><span className="text-muted">•</span>{w}</li>)}
                </ul>
              </Card>
            )}

            <TailorEngineCard engine={resume.tailor_engine} report={resume.ai_report} />

            <Card className="flex items-start gap-3">
              <ShieldCheck className={resume.validation.ok ? "mt-0.5 size-5 shrink-0 text-success" : "mt-0.5 size-5 shrink-0 text-warning"} aria-hidden />
              <div className="text-sm">
                {resume.validation.ok ? (
                  <p><strong>Fact-checked.</strong> Every employer, date, skill and metric matches your profile.</p>
                ) : (
                  <>
                    <p><strong>Tailoring was rejected</strong> because it changed facts, so your original resume is used:</p>
                    <ul className="mt-2 list-disc pl-4 text-muted">{resume.validation.issues.slice(0, 5).map((i) => <li key={i.path + i.message}>{i.message}</li>)}</ul>
                  </>
                )}
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <CardTitle className="flex items-center gap-2"><FileText className="size-4" aria-hidden /> Tailored resume</CardTitle>
                <ButtonLink href={`/print/resume/${job.id}`} target="_blank" variant="secondary" size="sm">Download PDF</ButtonLink>
              </div>
              <div className="overflow-x-auto p-4 sm:p-6">
                <div className="mx-auto min-w-[560px] max-w-[800px] rounded-lg bg-white p-8 text-neutral-900 shadow-sm">
                  <ResumeView r={resume.content} />
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      <Card>
        <CardTitle>Writing tools</CardTitle>
        <p className="mt-1 text-sm text-muted">Drafted by Claude from your profile and fact-checked. You review and send everything yourself.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink href={`/jobs/${job.id}/cover-letter`} variant="secondary" size="sm"><FileText className="size-3.5" aria-hidden /> Cover letter</ButtonLink>
          <ButtonLink href={`/jobs/${job.id}/referrals`} variant="secondary" size="sm"><Users className="size-3.5" aria-hidden /> Referrals</ButtonLink>
          <ButtonLink href={`/jobs/${job.id}/interview`} variant="secondary" size="sm"><BookOpen className="size-3.5" aria-hidden /> Interview prep</ButtonLink>
        </div>
      </Card>

      <Card>
        <details>
          <summary className="cursor-pointer font-semibold">Job description</summary>
          <p className="mt-4 whitespace-pre-wrap text-sm text-muted">{job.description}</p>
        </details>
      </Card>

      <form action={deleteJob.bind(null, job.id)}>
        <ConfirmSubmit variant="ghost" size="sm" className="text-danger" message="Delete this job and its tailored resume?">
          <Trash2 className="size-4" aria-hidden /> Delete job
        </ConfirmSubmit>
      </form>
    </div>
  );
}

function TailorEngineCard({ engine, report }: { engine: TailorEngine; report: AiReport | null }) {
  if (engine === "claude") {
    return (
      <Card className="flex items-start gap-3">
        <Sparkles className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
        <p className="text-sm">
          <strong>Rewritten by Claude</strong> for this job, then checked against your profile
          {report && report.attempts > 1 ? " (the first draft changed facts, so it was redone)" : ""}.
        </p>
      </Card>
    );
  }
  if (!report) return null;
  return (
    <Card className="flex items-start gap-3">
      <Sparkles className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      <div className="text-sm">
        {report.outcome === "rejected" ? (
          <>
            <p><strong>Claude&apos;s rewrite was rejected</strong> because it changed facts, so the standard tailoring is shown:</p>
            <ul className="mt-2 list-disc pl-4 text-muted">{report.issues.slice(0, 5).map((i) => <li key={i.path + i.message}>{i.message}</li>)}</ul>
          </>
        ) : (
          <p><strong>Claude was unavailable</strong>, so the standard tailoring is shown. Re-tailor to try again.</p>
        )}
      </div>
    </Card>
  );
}
