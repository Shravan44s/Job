import Link from "next/link";
import { CalendarDays, CheckCircle2, Circle, Download, MapPin, Trash2 } from "lucide-react";
import { INTERVIEW_OUTCOMES, localDate, type InterviewKind, type InterviewOutcome } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { Badge, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { formatDateTime, INTERVIEW_KIND_LABEL, requestTime, TIME_ZONE } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { deleteInterview, setOutcome, setPrepDone } from "./actions";
import { ScheduleForm } from "./schedule-form";

export const metadata = { title: "Interviews" };

type Row = {
  id: string;
  round: string;
  kind: InterviewKind;
  starts_at: string;
  duration_minutes: number;
  location: string | null;
  notes: string | null;
  prep_done: boolean;
  outcome: InterviewOutcome;
  applications: { id: string; jobs: { id: string; company: string; title: string } | null } | null;
};

const OUTCOME_TONE = { pending: "neutral", passed: "success", failed: "danger", cancelled: "neutral" } as const;
const OUTCOME_LABEL: Record<InterviewOutcome, string> = { pending: "Pending", passed: "Passed", failed: "Didn't pass", cancelled: "Cancelled" };
const chip = "rounded-lg bg-fg/5 px-2 py-1 text-[11px] text-muted transition hover:bg-fg/10 hover:text-fg";

const isHttp = (s: string) => /^https?:\/\//i.test(s);

export default async function InterviewsPage({ searchParams }: { searchParams: Promise<{ application?: string }> }) {
  const { application } = await searchParams;
  const { supabase } = await requireUser();
  const [{ data: interviews }, { data: apps }] = await Promise.all([
    supabase
      .from("interviews")
      .select("id, round, kind, starts_at, duration_minutes, location, notes, prep_done, outcome, applications(id, jobs(id, company, title))")
      .order("starts_at")
      .limit(500)
      .overrideTypes<Row[], { merge: false }>(),
    supabase
      .from("applications")
      .select("id, jobs(company, title)")
      .in("status", ["applied", "interview", "offer"])
      .order("updated_at", { ascending: false })
      .overrideTypes<{ id: string; jobs: { company: string; title: string } | null }[], { merge: false }>(),
  ]);

  const now = requestTime();
  const all = interviews ?? [];
  const upcoming = all.filter((i) => new Date(i.starts_at).getTime() + i.duration_minutes * 60_000 >= now && i.outcome !== "cancelled");
  const past = all.filter((i) => !upcoming.includes(i)).reverse();
  const options = (apps ?? []).filter((a) => a.jobs).map((a) => ({ id: a.id, label: `${a.jobs!.title} · ${a.jobs!.company}` }));

  // Group upcoming interviews by local calendar day.
  const days = new Map<string, Row[]>();
  for (const i of upcoming) {
    const d = localDate(new Date(i.starts_at), TIME_ZONE);
    days.set(d, [...(days.get(d) ?? []), i]);
  }
  const today = localDate(new Date(), TIME_ZONE);
  const tomorrow = localDate(new Date(now + 86_400_000), TIME_ZONE);
  const dayLabel = (d: string) =>
    d === today ? "Today" : d === tomorrow ? "Tomorrow" : formatDateTime(`${d}T12:00:00Z`, { hour: undefined, minute: undefined, timeZone: "UTC" });

  const card = (i: Row) => {
    const job = i.applications?.jobs;
    const soon = new Date(i.starts_at).getTime() - now < 36 * 3_600_000;
    return (
      <Card key={i.id} className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-medium">{i.round}</p>
            {job && (
              <Link href={`/jobs/${job.id}`} className="text-sm text-muted hover:underline">{job.title} · {job.company}</Link>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            <Badge tone="brand">{INTERVIEW_KIND_LABEL[i.kind]}</Badge>
            <Badge tone={OUTCOME_TONE[i.outcome]}>{OUTCOME_LABEL[i.outcome]}</Badge>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          <CalendarDays className="size-4 text-muted" aria-hidden /> {formatDateTime(i.starts_at)} · {i.duration_minutes} min
        </p>
        {i.location && (
          <p className="mt-1 flex items-center gap-1.5 break-all text-sm text-muted">
            <MapPin className="size-4 shrink-0" aria-hidden />
            {isHttp(i.location) ? <a href={i.location} target="_blank" rel="noopener noreferrer" className="underline">{i.location}</a> : i.location}
          </p>
        )}
        {i.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{i.notes}</p>}

        {i.outcome === "pending" && (
          <form action={setPrepDone.bind(null, i.id, !i.prep_done)} className="mt-3">
            <button
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1 text-sm transition hover:bg-fg/5",
                !i.prep_done && soon && "bg-warning/15 text-warning",
              )}
            >
              {i.prep_done ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <Circle className="size-4" aria-hidden />}
              {i.prep_done ? "Prepped" : soon ? "Prep needed — it's coming up" : "Mark prep done"}
            </button>
          </form>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1">
          {INTERVIEW_OUTCOMES.filter((o) => o !== i.outcome).map((o) => (
            <form key={o} action={setOutcome.bind(null, i.id, o)}>
              <button className={chip}>{OUTCOME_LABEL[o]}</button>
            </form>
          ))}
          <a href={`/interviews/ics?id=${i.id}`} className={chip}><Download className="mr-1 inline size-3" aria-hidden />.ics</a>
          <form action={deleteInterview.bind(null, i.id)} className="ml-auto">
            <button className={cn(chip, "text-danger")} aria-label="Delete interview"><Trash2 className="size-3" aria-hidden /></button>
          </form>
        </div>
      </Card>
    );
  };

  return (
    <>
      <PageHeader
        title="Interviews"
        subtitle="Your interview calendar, with day-before prep reminders."
        actions={
          upcoming.length > 0 ? (
            <a href="/interviews/ics" className={buttonClass("secondary")}>
              <Download className="size-4" aria-hidden /> Add all to calendar (.ics)
            </a>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,380px)]">
        <div className="space-y-6">
          {upcoming.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="size-6" />}
              title="No upcoming interviews"
              body="Schedule one here when a recruiter gets back to you. You'll get a prep reminder the day before."
            />
          ) : (
            [...days.entries()].map(([d, items]) => (
              <section key={d}>
                <h2 className="mb-2 text-sm font-semibold">{dayLabel(d)}</h2>
                <div className="space-y-3">{items.map(card)}</div>
              </section>
            ))
          )}
          {past.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold">Past and cancelled ({past.length})</summary>
              <div className="mt-3 space-y-3">{past.map(card)}</div>
            </details>
          )}
        </div>
        <Card id="schedule" className="h-fit">
          <CardTitle className="mb-4">Schedule an interview</CardTitle>
          {options.length === 0 ? (
            <p className="text-sm text-muted">Interviews attach to submitted applications. Submit one from the review queue first.</p>
          ) : (
            <ScheduleForm applications={options} defaultApplication={options.some((o) => o.id === application) ? application : undefined} />
          )}
        </Card>
      </div>
    </>
  );
}
