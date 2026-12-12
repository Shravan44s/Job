import Link from "next/link";
import { BarChart3, CalendarDays, Ghost, KanbanSquare } from "lucide-react";
import { GHOSTED_AFTER_DAYS, nextStatuses, REASON_LABEL, type ApplicationStatus } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { relativeDate, STATUS_META } from "@/lib/format";
import { formatDateTime, loadTrackedApplications, requestTime, type TrackedApplication } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { logApplicationEvent, moveApplication } from "./actions";
import { RejectForm } from "./reject-form";

export const metadata = { title: "Pipeline" };

type ColumnKey = "applied" | "interview" | "offer" | "ghosted" | "rejected";
const COLUMNS: { key: ColumnKey; label: string; accent: string }[] = [
  { key: "applied", label: STATUS_META.applied.label, accent: "bg-muted" },
  { key: "interview", label: STATUS_META.interview.label, accent: "bg-brand-solid" },
  { key: "offer", label: STATUS_META.offer.label, accent: "bg-fg" },
  { key: "ghosted", label: "Ghosted", accent: "bg-warning" },
  { key: "rejected", label: STATUS_META.rejected.label, accent: "bg-danger" },
];
// Rejected is handled by RejectForm so the reason gets recorded.
const MOVABLE = new Set<ApplicationStatus>(["interview", "offer", "withdrawn"]);

function columnOf(a: TrackedApplication): ColumnKey | null {
  if (a.tracking.ghosted) return "ghosted";
  return a.status === "withdrawn" ? null : (a.status as ColumnKey);
}

const chip = "rounded-lg bg-fg/5 px-2 py-1 text-[11px] text-muted transition hover:bg-fg/10 hover:text-fg";

export default async function ApplicationsPage() {
  const { supabase } = await requireUser();
  const apps = await loadTrackedApplications(supabase);
  const now = requestTime();
  const due = apps.filter((a) => a.tracking.followUpDue).length;

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={
          due > 0
            ? `Track every application from submission to offer. ${due} follow-up${due === 1 ? "" : "s"} due.`
            : "Track every application from submission to offer."
        }
        actions={
          <>
            <ButtonLink href="/interviews" variant="secondary" size="sm"><CalendarDays className="size-4" aria-hidden /> Interviews</ButtonLink>
            <ButtonLink href="/insights" variant="secondary" size="sm"><BarChart3 className="size-4" aria-hidden /> Insights</ButtonLink>
          </>
        }
      />
      {apps.length === 0 ? (
        <EmptyState
          icon={<KanbanSquare className="size-6" />}
          title="No submitted applications yet"
          body="Once you approve and submit applications from the review queue, they'll appear here."
          action={<ButtonLink href="/review">Go to review</ButtonLink>}
        />
      ) : (
        <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
          {COLUMNS.map((col) => {
            const items = apps.filter((a) => columnOf(a) === col.key);
            return (
              <section key={col.key} className="w-[78vw] shrink-0 snap-start sm:w-72 lg:w-auto" aria-label={col.label}>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <span className={cn("size-2 rounded-full", col.accent)} aria-hidden />
                  {col.label}
                  <span className="text-muted">{items.length}</span>
                </h2>
                {col.key === "ghosted" && items.length > 0 && (
                  <p className="mb-2 text-[11px] text-muted">No reply for {GHOSTED_AFTER_DAYS}+ days. Log a reply to revive, or close it out.</p>
                )}
                <ul className="space-y-2">
                  {items.map((a) => {
                    const moves = nextStatuses(a.status).filter((s) => MOVABLE.has(s));
                    const nextInterview = a.interviews.find((i) => i.outcome !== "cancelled" && new Date(i.startsAt).getTime() > now);
                    const open = a.status === "applied" || a.status === "interview";
                    return (
                      <li key={a.id}>
                        <Card className="p-3">
                          <Link href={`/jobs/${a.job.id}`} className="block font-medium hover:underline">{a.job.title}</Link>
                          <p className="text-xs text-muted">
                            {a.job.company}{a.appliedAt ? ` · applied ${relativeDate(a.appliedAt)}` : ""}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {a.tracking.followUpDue && <Badge tone="warning">Follow-up due</Badge>}
                            {a.tracking.ghosted && (
                              <Badge tone="warning"><Ghost className="size-3" aria-hidden /> {a.tracking.daysQuiet}d quiet</Badge>
                            )}
                            {nextInterview && <Badge tone="brand"><CalendarDays className="size-3" aria-hidden /> {formatDateTime(nextInterview.startsAt)}</Badge>}
                            {a.rejection && <Badge tone="danger">{REASON_LABEL[a.rejection.reason]}</Badge>}
                          </div>
                          {open && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {moves.map((to) => (
                                <form key={to} action={moveApplication.bind(null, a.id)}>
                                  <input type="hidden" name="to" value={to} />
                                  <button className={chip}>→ {STATUS_META[to].label}</button>
                                </form>
                              ))}
                              {(a.tracking.followUpDue || a.tracking.ghosted) && (
                                <form action={logApplicationEvent.bind(null, a.id, "follow_up")}>
                                  <button className={chip}>✓ Followed up</button>
                                </form>
                              )}
                              <form action={logApplicationEvent.bind(null, a.id, "response")}>
                                <button className={chip}>Got a reply</button>
                              </form>
                              <Link href={`/interviews?application=${a.id}#schedule`} className={chip}>+ Interview</Link>
                              <RejectForm applicationId={a.id} status={a.status} interviews={a.interviews.length} ghosted={a.tracking.ghosted} />
                            </div>
                          )}
                          {a.status === "offer" && moves.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {moves.map((to) => (
                                <form key={to} action={moveApplication.bind(null, a.id)}>
                                  <input type="hidden" name="to" value={to} />
                                  <button className={chip}>→ {STATUS_META[to].label}</button>
                                </form>
                              ))}
                            </div>
                          )}
                        </Card>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
