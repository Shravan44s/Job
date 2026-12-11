import { CheckSquare, Download, ExternalLink, Mail } from "lucide-react";
import type { ApplyMethod, JobSource } from "@jobpilot/core";
import type { ValidationResult } from "@jobpilot/ats";
import { requireUser } from "@/lib/supabase/server";
import { Badge, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";
import { first } from "@/lib/format";
import { ReviewQueue, type QueueItem } from "./review-queue";
import { markApplied, unapprove } from "./actions";

export const metadata = { title: "Review" };

type Row = {
  id: string;
  status: "queued" | "approved";
  method: ApplyMethod;
  resume_id: string | null;
  jobs: { id: string; company: string; title: string; location: string | null; source: JobSource; apply_url: string | null; apply_email: string | null } | null;
  resumes: { ats_score: number | null; base_score: number | null; validation: ValidationResult | null } | null;
};

export default async function ReviewPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("applications")
    .select("id, status, method, resume_id, jobs(id, company, title, location, source, apply_url, apply_email), resumes(ats_score, base_score, validation)")
    .in("status", ["queued", "approved"])
    .order("updated_at", { ascending: false })
    .limit(200)
    .overrideTypes<Row[], { merge: false }>();
  const rows = (data ?? []).filter((r) => r.jobs);

  const queue: QueueItem[] = rows
    .filter((r) => r.status === "queued")
    .map((r) => {
      const res = first(r.resumes);
      return {
        id: r.id,
        jobId: r.jobs!.id,
        company: r.jobs!.company,
        title: r.jobs!.title,
        location: r.jobs!.location,
        source: r.jobs!.source,
        method: r.method,
        tailored: Boolean(r.resume_id),
        factChecked: res?.validation?.ok ?? false,
        score: res?.ats_score ?? null,
        baseScore: res?.base_score ?? null,
      };
    });
  const approved = rows.filter((r) => r.status === "approved");

  return (
    <>
      <PageHeader title="Review & apply" subtitle="Nothing is sent until you approve it." />

      {queue.length === 0 && approved.length === 0 && (
        <EmptyState
          icon={<CheckSquare className="size-6" />}
          title="Your review queue is empty"
          body="Open a job and choose “Add to review queue” once you're happy with the tailored resume."
          action={<ButtonLink href="/jobs">Browse jobs</ButtonLink>}
        />
      )}

      {queue.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">Awaiting approval · {queue.length}</h2>
          <ReviewQueue items={queue} />
        </section>
      )}

      {approved.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">Approved — ready to submit · {approved.length}</h2>
          <ul className="space-y-2">
            {approved.map((r) => {
              const j = r.jobs!;
              const subject = encodeURIComponent(`Application: ${j.title}`);
              return (
                <li key={r.id}>
                  <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{j.title}</p>
                      <p className="truncate text-xs text-muted">{j.company}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ButtonLink href={`/print/resume/${j.id}`} target="_blank" variant="secondary" size="sm">
                        <Download className="size-3.5" aria-hidden /> Resume
                      </ButtonLink>
                      {r.method === "email" && j.apply_email ? (
                        <ButtonLink href={`mailto:${encodeURIComponent(j.apply_email)}?subject=${subject}`} variant="secondary" size="sm">
                          <Mail className="size-3.5" aria-hidden /> Email
                        </ButtonLink>
                      ) : j.apply_url ? (
                        <ButtonLink href={j.apply_url} target="_blank" rel="noopener noreferrer" variant="secondary" size="sm">
                          <ExternalLink className="size-3.5" aria-hidden /> Open application
                        </ButtonLink>
                      ) : (
                        <Badge>No apply link</Badge>
                      )}
                      <form action={markApplied.bind(null, r.id)}>
                        <PendingButton size="sm">I&apos;ve submitted it</PendingButton>
                      </form>
                      <form action={unapprove.bind(null, r.id)}>
                        <PendingButton size="sm" variant="ghost">Undo</PendingButton>
                      </form>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Card className="mt-4 text-sm text-muted">
            <CardTitle className="mb-1 text-fg">Coming next: one-click submission</CardTitle>
            Connect Gmail to send email applications with your tailored resume attached, and install the JobPilot
            browser extension to autofill LinkedIn, Naukri and company portals. You&apos;ll still press Submit yourself.
          </Card>
        </section>
      )}
    </>
  );
}
