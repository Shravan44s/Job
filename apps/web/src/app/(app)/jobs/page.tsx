import Link from "next/link";
import { Briefcase, HandCoins, ListChecks, Plus } from "lucide-react";
import type { ApplicationStatus, JobSource } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { first, relativeDate, SOURCE_LABEL, STATUS_META } from "@/lib/format";

export const metadata = { title: "Jobs" };

type Row = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  source: JobSource;
  created_at: string;
  skipped_at: string | null;
  resumes: { ats_score: number | null; base_score: number | null }[];
  applications: { status: ApplicationStatus }[];
};

export default async function JobsPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("jobs")
    .select("id, company, title, location, source, created_at, skipped_at, resumes(ats_score, base_score), applications(status)")
    .order("created_at", { ascending: false })
    .limit(200)
    .overrideTypes<Row[], { merge: false }>();
  const jobs = data ?? [];

  return (
    <>
      <PageHeader
        title="Jobs"
        subtitle={`${jobs.length} saved ${jobs.length === 1 ? "job" : "jobs"}`}
        actions={
          <>
            <ButtonLink href="/jobs/triage" variant="secondary"><ListChecks className="size-4" aria-hidden /> Should I apply?</ButtonLink>
            <ButtonLink href="/offers" variant="secondary"><HandCoins className="size-4" aria-hidden /> Offers</ButtonLink>
            <ButtonLink href="/jobs/new"><Plus className="size-4" aria-hidden /> Add job</ButtonLink>
          </>
        }
      />
      {jobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="size-6" />}
          title="No jobs yet"
          body="Paste a job description to get a tailored, ATS-scored resume in seconds."
          action={<ButtonLink href="/jobs/new">Add your first job</ButtonLink>}
        />
      ) : (
        <ul className="grid gap-3">
          {jobs.map((j) => {
            const resume = first(j.resumes);
            const status = first(j.applications)?.status ?? "discovered";
            const meta = STATUS_META[status];
            return (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}`}>
                  <Card className="flex items-center gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/12 font-semibold text-brand">
                      {j.company.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{j.title}</p>
                      <p className="truncate text-sm text-muted">
                        {j.company}{j.location ? ` · ${j.location}` : ""} · {SOURCE_LABEL[j.source]} · {relativeDate(j.created_at)}
                      </p>
                    </div>
                    <div className="hidden shrink-0 items-center gap-2 sm:flex">
                      {resume?.ats_score != null && (
                        <span className="text-sm tabular-nums text-muted">
                          {resume.base_score} → <span className="font-semibold text-fg">{resume.ats_score}</span>
                        </span>
                      )}
                      <Badge tone={meta.tone}>{j.skipped_at && (status === "discovered" || status === "tailored") ? "Skipped" : meta.label}</Badge>
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
