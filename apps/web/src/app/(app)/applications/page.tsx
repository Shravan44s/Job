import Link from "next/link";
import { KanbanSquare } from "lucide-react";
import { nextStatuses, type ApplicationStatus } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { relativeDate, STATUS_META } from "@/lib/format";
import { cn } from "@/lib/utils";
import { moveApplication } from "./actions";

export const metadata = { title: "Pipeline" };

const COLUMNS: { status: ApplicationStatus; accent: string }[] = [
  { status: "applied", accent: "bg-muted" },
  { status: "interview", accent: "bg-brand-solid" },
  { status: "offer", accent: "bg-fg" },
  { status: "rejected", accent: "bg-danger" },
];
const MOVABLE = new Set<ApplicationStatus>(["interview", "offer", "rejected", "withdrawn"]);

type Row = {
  id: string;
  status: ApplicationStatus;
  applied_at: string | null;
  jobs: { id: string; company: string; title: string } | null;
};

export default async function ApplicationsPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("applications")
    .select("id, status, applied_at, jobs(id, company, title)")
    .in("status", COLUMNS.map((c) => c.status))
    .order("updated_at", { ascending: false })
    .limit(500)
    .overrideTypes<Row[], { merge: false }>();
  const rows = (data ?? []).filter((r) => r.jobs);

  return (
    <>
      <PageHeader title="Pipeline" subtitle="Track every application from submission to offer." />
      {rows.length === 0 ? (
        <EmptyState
          icon={<KanbanSquare className="size-6" />}
          title="No submitted applications yet"
          body="Once you approve and submit applications from the review queue, they'll appear here."
          action={<ButtonLink href="/review">Go to review</ButtonLink>}
        />
      ) : (
        <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
          {COLUMNS.map((col) => {
            const items = rows.filter((r) => r.status === col.status);
            return (
              <section key={col.status} className="w-[78vw] shrink-0 snap-start sm:w-72 md:w-auto" aria-label={STATUS_META[col.status].label}>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <span className={cn("size-2 rounded-full", col.accent)} aria-hidden />
                  {STATUS_META[col.status].label}
                  <span className="text-muted">{items.length}</span>
                </h2>
                <ul className="space-y-2">
                  {items.map((r) => {
                    const moves = nextStatuses(r.status).filter((s) => MOVABLE.has(s));
                    return (
                      <li key={r.id}>
                        <Card className="p-3">
                          <Link href={`/jobs/${r.jobs!.id}`} className="block font-medium hover:underline">{r.jobs!.title}</Link>
                          <p className="text-xs text-muted">
                            {r.jobs!.company}{r.applied_at ? ` · applied ${relativeDate(r.applied_at)}` : ""}
                          </p>
                          {moves.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {moves.map((to) => (
                                <form key={to} action={moveApplication.bind(null, r.id)}>
                                  <input type="hidden" name="to" value={to} />
                                  <button className="rounded-lg bg-fg/5 px-2 py-1 text-[11px] text-muted transition hover:bg-fg/10 hover:text-fg">
                                    → {STATUS_META[to].label}
                                  </button>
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
