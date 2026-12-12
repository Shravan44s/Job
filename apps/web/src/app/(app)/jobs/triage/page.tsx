import Link from "next/link";
import { EyeOff, ListChecks, Undo2 } from "lucide-react";
import { formatSalaryRange, triageJob, type TriageResult, type TriageVerdict } from "@jobpilot/core";
import type { AtsResult } from "@jobpilot/ats";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/pipeline";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";
import { first } from "@/lib/format";
import { GHOST_META, ghostCheck, INTAKE_COLUMNS, roleKey, salaryOf, type IntakeRow } from "@/lib/intake";
import { setSkipped } from "../actions";

export const metadata = { title: "Should I apply?" };

type Row = IntakeRow & {
  id: string;
  resumes: { ats_score: number | null; ats_report: AtsResult | null }[];
};

const VERDICTS: { key: TriageVerdict; title: string; tone: "success" | "warning" | "danger" | "neutral" }[] = [
  { key: "apply", title: "Apply", tone: "success" },
  { key: "maybe", title: "Maybe", tone: "warning" },
  { key: "skip", title: "Probably skip", tone: "danger" },
  { key: "unscored", title: "Not scored yet", tone: "neutral" },
];

export default async function TriagePage() {
  const { supabase } = await requireUser();
  const [{ data }, { data: all }, profile] = await Promise.all([
    supabase
      .from("jobs")
      .select(`id, ${INTAKE_COLUMNS}, resumes(ats_score, ats_report), applications!inner(status)`)
      .in("applications.status", ["discovered", "tailored"])
      .order("created_at", { ascending: false })
      .limit(300)
      .overrideTypes<Row[], { merge: false }>(),
    supabase.from("jobs").select("company, title").limit(2000),
    getProfile(supabase),
  ]);

  const roleCounts = new Map<string, number>();
  for (const j of all ?? []) roleCounts.set(roleKey(j), (roleCounts.get(roleKey(j)) ?? 0) + 1);

  const rows = (data ?? []).map((j) => {
    const resume = first(j.resumes);
    const ghost = ghostCheck(j, (roleCounts.get(roleKey(j)) ?? 1) - 1);
    const triage = triageJob({
      atsScore: resume?.ats_score ?? null,
      missingMustHave: resume?.ats_report?.missingMustHave ?? [],
      ghost: ghost.level,
      salary: salaryOf(j),
      minSalary: profile?.preferences.minSalary,
      minSalaryCurrency: profile?.preferences.currency,
    });
    return { job: j, ghost, triage };
  });
  const active = rows.filter((r) => !r.job.skipped_at).sort((a, b) => b.triage.rank - a.triage.rank);
  const skipped = rows.filter((r) => r.job.skipped_at);

  return (
    <>
      <PageHeader
        title="Should I apply?"
        subtitle="Saved jobs you haven't queued yet, ranked by ATS match, missing required skills, posting quality and pay."
        actions={<ButtonLink href="/jobs" variant="secondary">All jobs</ButtonLink>}
      />
      {active.length === 0 && skipped.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-6" />}
          title="Nothing to triage"
          body="Jobs you save show up here until you queue them for review or skip them."
          action={<ButtonLink href="/jobs/new">Add a job</ButtonLink>}
        />
      ) : (
        <div className="space-y-8">
          {VERDICTS.map((v) => {
            const items = active.filter((r) => r.triage.verdict === v.key);
            if (items.length === 0) return null;
            return (
              <section key={v.key} aria-label={v.title}>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Badge tone={v.tone}>{v.title}</Badge>
                  <span className="text-muted">{items.length}</span>
                </h2>
                <ul className="grid gap-3">
                  {items.map(({ job, ghost, triage }) => (
                    <TriageCard key={job.id} job={job} ghostLevel={ghost.level} triage={triage} />
                  ))}
                </ul>
              </section>
            );
          })}
          {skipped.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-muted">Skipped ({skipped.length})</summary>
              <ul className="mt-3 grid gap-2">
                {skipped.map(({ job }) => (
                  <li key={job.id}>
                    <Card className="flex items-center gap-3 p-3">
                      <Link href={`/jobs/${job.id}`} className="min-w-0 flex-1 truncate text-sm">
                        {job.title} <span className="text-muted">· {job.company}</span>
                      </Link>
                      <form action={setSkipped.bind(null, job.id, false)}>
                        <PendingButton variant="ghost" size="sm"><Undo2 className="size-3.5" aria-hidden /> Unskip</PendingButton>
                      </form>
                    </Card>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </>
  );
}

function TriageCard({ job, ghostLevel, triage }: { job: Row; ghostLevel: keyof typeof GHOST_META; triage: TriageResult }) {
  const pay = formatSalaryRange(salaryOf(job));
  return (
    <li>
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <Link href={`/jobs/${job.id}`} className="font-medium hover:underline">{job.title}</Link>
          <p className="truncate text-sm text-muted">{job.company}{pay ? ` · ${pay}` : ""}</p>
          <ul className="mt-2 space-y-0.5 text-xs text-muted">
            {triage.reasons.map((r) => <li key={r}>• {r}</li>)}
          </ul>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {ghostLevel !== "ok" && <Badge tone={GHOST_META[ghostLevel].tone}>{GHOST_META[ghostLevel].label}</Badge>}
          <ButtonLink href={`/jobs/${job.id}`} variant="secondary" size="sm">Open</ButtonLink>
          <form action={setSkipped.bind(null, job.id, true)}>
            <PendingButton variant="ghost" size="sm" aria-label={`Skip ${job.title}`}><EyeOff className="size-3.5" aria-hidden /> Skip</PendingButton>
          </form>
        </div>
      </Card>
    </li>
  );
}
