import { BarChart3, Lightbulb, Target, XCircle } from "lucide-react";
import {
  funnelBy,
  funnelTotal,
  REASON_LABEL,
  rejectionInsights,
  roleFamily,
  STAGE_LABEL,
  type AnalyticsDimension,
  type FunnelRow,
  type RejectionReason,
  type RejectionStage,
} from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PendingButton } from "@/components/pending-button";
import { SOURCE_LABEL } from "@/lib/format";
import { loadTrackedApplications, toAnalyticsRecords } from "@/lib/tracking";
import { loadWeekProgress } from "@/lib/goals";
import { cn } from "@/lib/utils";
import { saveWeeklyGoal } from "./actions";

export const metadata = { title: "Insights" };

const DIMENSIONS: { dim: AnalyticsDimension; title: string }[] = [
  { dim: "source", title: "By source" },
  { dim: "resumeVersion", title: "By resume version" },
  { dim: "role", title: "By role" },
];

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-fg/8">
      <div className={cn("h-full rounded-full bg-brand-solid", className)} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

function FunnelTable({ rows, best }: { rows: FunnelRow[]; best?: string }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="py-1 font-medium"> </th>
          <th className="py-1 text-right font-medium">Sent</th>
          <th className="py-1 text-right font-medium">Response</th>
          <th className="py-1 text-right font-medium">Interview</th>
          <th className="py-1 text-right font-medium">Offers</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-border">
            <td className="py-2 pr-2">
              {r.key}
              {best === r.key && <span className="ml-1.5 rounded-full bg-success/15 px-1.5 text-[10px] font-medium text-success">best</span>}
            </td>
            <td className="py-2 text-right tabular-nums">{r.applied}</td>
            <td className="py-2 text-right tabular-nums">{r.responseRate}%</td>
            <td className="py-2 text-right tabular-nums">{r.interviewRate}%</td>
            <td className="py-2 text-right tabular-nums">{r.offers}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Group with the best interview rate among groups with enough data to mean something. */
function bestOf(rows: FunnelRow[]): string | undefined {
  const eligible = rows.filter((r) => r.applied >= 3);
  if (eligible.length < 2) return undefined;
  const top = [...eligible].sort((a, b) => b.interviewRate - a.interviewRate || b.responseRate - a.responseRate)[0]!;
  return top.interviewRate > 0 ? top.key : undefined;
}

export default async function InsightsPage() {
  const { supabase } = await requireUser();
  const apps = await loadTrackedApplications(supabase);
  const week = await loadWeekProgress(supabase, apps);
  const records = toAnalyticsRecords(apps);
  const total = funnelTotal(records);
  const ghosted = apps.filter((a) => a.tracking.ghosted).length;

  const rejections = rejectionInsights(
    apps.flatMap((a) =>
      a.rejection ? [{ ...a.rejection, role: roleFamily(a.job.title), source: SOURCE_LABEL[a.job.source] }] : [],
    ),
  );
  const unlabelled = apps.filter((a) => a.status === "rejected" && !a.rejection).length;
  const maxStage = Math.max(1, ...rejections.byStage.map((c) => c.count));
  const maxReason = Math.max(1, ...rejections.byReason.map((c) => c.count));
  const maxHistory = Math.max(1, ...week.history.map((h) => Math.max(h.applications, h.target ?? 0)));

  return (
    <>
      <PageHeader title="Insights" subtitle="What's working in your search, and your goals for the week." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle className="flex items-center gap-2"><Target className="size-4 text-brand" aria-hidden /> This week</CardTitle>
          <p className="mt-1 text-xs text-muted">{fmtDay(week.weekStart)} – {fmtDay(week.weekEnd)}</p>
          {week.hasGoal ? (
            <dl className="mt-4 space-y-3">
              {week.items.map((g) => (
                <div key={g.key}>
                  <div className="mb-1 flex justify-between text-sm">
                    <dt>{g.label}</dt>
                    <dd className="tabular-nums">
                      {g.done}<span className="text-muted"> / {g.target}</span>
                      {g.target > 0 && g.done >= g.target && <span className="ml-1">✅</span>}
                    </dd>
                  </div>
                  <Bar value={g.done} max={g.target} className={g.target > 0 && g.done >= g.target ? "bg-success" : undefined} />
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-4 text-sm text-muted">Set a target for the week. Small, steady numbers beat bursts.</p>
          )}
          <details className="mt-5" open={!week.hasGoal}>
            <summary className="cursor-pointer text-sm font-medium">{week.hasGoal ? "Change goals" : "Set goals"}</summary>
            <form action={saveWeeklyGoal} className="mt-3 grid grid-cols-3 gap-3">
              <Field label="Applications">
                <Input name="applications" type="number" min={0} max={200} defaultValue={week.items[0]!.target || 10} />
              </Field>
              <Field label="Follow-ups">
                <Input name="followUps" type="number" min={0} max={200} defaultValue={week.items[1]!.target || 5} />
              </Field>
              <Field label="Interview preps">
                <Input name="interviewsPrepped" type="number" min={0} max={50} defaultValue={week.items[2]!.target || 0} />
              </Field>
              <PendingButton size="sm" className="col-span-3 w-fit">Save goals</PendingButton>
            </form>
          </details>
          <div className="mt-6">
            <p className="mb-2 text-xs text-muted">Applications per week</p>
            <div className="flex h-24 items-end gap-2">
              {week.history.map((h) => (
                <div key={h.weekStart} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] tabular-nums text-muted">{h.applications}</span>
                  <div className="relative w-full flex-1">
                    {h.target != null && h.target > 0 && (
                      <div className="absolute inset-x-0 border-t border-dashed border-muted" style={{ bottom: `${(h.target / maxHistory) * 100}%` }} title={`Goal ${h.target}`} />
                    )}
                    <div
                      className={cn("absolute inset-x-1 bottom-0 rounded-t bg-brand-solid", h.weekStart !== week.weekStart && "opacity-60")}
                      style={{ height: `${(h.applications / maxHistory) * 100}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-muted">{fmtDay(h.weekStart)}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <CardTitle className="flex items-center gap-2"><BarChart3 className="size-4 text-brand" aria-hidden /> Funnel</CardTitle>
          {total.applied === 0 ? (
            <p className="mt-4 text-sm text-muted">Analytics appear once you&apos;ve submitted applications.</p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Sent", value: total.applied },
                  { label: "Response rate", value: `${total.responseRate}%` },
                  { label: "Interview rate", value: `${total.interviewRate}%` },
                  { label: "Offers", value: total.offers },
                ].map((s) => (
                  <div key={s.label}>
                    <p className="text-2xl font-semibold tabular-nums">{s.value}</p>
                    <p className="text-[11px] text-muted">{s.label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-muted">
                A response is an interview, an offer or a rejection with a reason. {ghosted > 0 && `${ghosted} application${ghosted === 1 ? " has" : "s have"} gone quiet for 3+ weeks.`}
              </p>
            </>
          )}
        </Card>
      </div>

      {total.applied > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {DIMENSIONS.map(({ dim, title }) => {
            const rows = funnelBy(records, dim);
            return (
              <Card key={dim}>
                <CardTitle className="mb-3">{title}</CardTitle>
                <FunnelTable rows={rows} best={bestOf(rows)} />
              </Card>
            );
          })}
        </div>
      )}

      <Card className="mt-6">
        <CardTitle className="flex items-center gap-2"><XCircle className="size-4 text-danger" aria-hidden /> Rejection insights</CardTitle>
        {rejections.total === 0 ? (
          <div className="mt-4 text-sm text-muted">
            <p>When you mark an application rejected, log the stage and reason. Patterns show up here after a few.</p>
            {unlabelled > 0 && <p className="mt-1">{unlabelled} earlier rejection{unlabelled === 1 ? " has" : "s have"} no reason logged.</p>}
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs text-muted">Where it ended</p>
                <dl className="space-y-2">
                  {rejections.byStage.map((c) => (
                    <div key={c.key}>
                      <div className="mb-1 flex justify-between text-sm"><dt>{STAGE_LABEL[c.key as RejectionStage]}</dt><dd className="tabular-nums">{c.count}</dd></div>
                      <Bar value={c.count} max={maxStage} className="bg-danger" />
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <p className="mb-2 text-xs text-muted">Why</p>
                <dl className="space-y-2">
                  {rejections.byReason.map((c) => (
                    <div key={c.key}>
                      <div className="mb-1 flex justify-between text-sm"><dt>{REASON_LABEL[c.key as RejectionReason]}</dt><dd className="tabular-nums">{c.count}</dd></div>
                      <Bar value={c.count} max={maxReason} className="bg-warning" />
                    </div>
                  ))}
                </dl>
              </div>
            </div>
            {rejections.tips.length > 0 ? (
              <ul className="mt-6 space-y-2">
                {rejections.tips.map((t) => (
                  <li key={t} className="flex gap-2 text-sm"><Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />{t}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-6 text-sm text-muted">Log a few more rejections to see patterns.</p>
            )}
          </>
        )}
      </Card>

      {apps.length === 0 && (
        <div className="mt-6">
          <EmptyState
            icon={<BarChart3 className="size-6" />}
            title="Nothing to analyse yet"
            body="Submit applications from the review queue and track replies on the pipeline board."
            action={<ButtonLink href="/review">Go to review</ButtonLink>}
          />
        </div>
      )}
    </>
  );
}
