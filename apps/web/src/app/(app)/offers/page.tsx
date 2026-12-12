import Link from "next/link";
import { HandCoins, Pencil, Trash2 } from "lucide-react";
import { bestIndex, formatMoney, summarizeOffer, type OfferSummary } from "@jobpilot/core";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/pipeline";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { cn } from "@/lib/utils";
import { deleteOffer } from "./actions";
import { OfferForm, type OfferValues } from "./offer-form";

export const metadata = { title: "Offers" };

type OfferRow = {
  id: string;
  job_id: string;
  currency: string;
  base: number;
  variable: number;
  variable_payout: number;
  joining_bonus: number;
  equity_annual: number;
  employer_pf: number;
  gratuity: number;
  insurance: number;
  other_benefits: number;
  deadline: string | null;
  notes: string | null;
  jobs: { company: string; title: string } | null;
};

function toValues(o: OfferRow): OfferValues {
  return {
    jobId: o.job_id,
    currency: o.currency,
    base: o.base,
    variable: o.variable,
    variablePayout: o.variable_payout,
    joiningBonus: o.joining_bonus,
    equityAnnual: o.equity_annual,
    employerPf: o.employer_pf,
    gratuity: o.gratuity,
    insurance: o.insurance,
    otherBenefits: o.other_benefits,
    deadline: o.deadline,
    notes: o.notes,
  };
}

type Line = { label: string; hint?: string; value: (o: OfferRow, s: OfferSummary) => number; highlight?: boolean };

const SUMMARY: Line[] = [
  { label: "CTC (as quoted)", hint: "Excludes the one-time joining bonus", value: (_, s) => s.ctc },
  { label: "Cash per year", hint: "Fixed + variable at the expected payout", value: (_, s) => s.annualCash, highlight: true },
  { label: "First-year value", hint: "Cash + joining bonus + equity", value: (_, s) => s.firstYearValue, highlight: true },
  { label: "Monthly in-hand, before tax", hint: "Fixed − your own PF, ÷ 12", value: (_, s) => s.monthlyInHandPreTax, highlight: true },
];
const BREAKDOWN: Line[] = [
  { label: "Fixed / base", value: (o) => o.base },
  { label: "Variable (target)", value: (o) => o.variable },
  { label: "Joining bonus", value: (o) => o.joining_bonus },
  { label: "ESOPs / RSUs per year", value: (o) => o.equity_annual },
  { label: "Employer PF", value: (o) => o.employer_pf },
  { label: "Gratuity", value: (o) => o.gratuity },
  { label: "Insurance", value: (o) => o.insurance },
  { label: "Other benefits", value: (o) => o.other_benefits },
];

export default async function OffersPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { job: jobParam } = await searchParams;
  const selectedJob = z.uuid().safeParse(jobParam).success ? jobParam : undefined;
  const { supabase } = await requireUser();
  const [{ data: offerData }, { data: jobData }, profile] = await Promise.all([
    supabase
      .from("offers")
      .select("id, job_id, currency, base, variable, variable_payout, joining_bonus, equity_annual, employer_pf, gratuity, insurance, other_benefits, deadline, notes, jobs(company, title)")
      .order("created_at", { ascending: true })
      .overrideTypes<OfferRow[], { merge: false }>(),
    supabase.from("jobs").select("id, company, title").order("created_at", { ascending: false }).limit(300),
    getProfile(supabase),
  ]);
  const offers = offerData ?? [];
  const summaries = offers.map((o) =>
    summarizeOffer({
      base: o.base,
      variable: o.variable,
      variablePayout: o.variable_payout,
      joiningBonus: o.joining_bonus,
      equityAnnual: o.equity_annual,
      employerPf: o.employer_pf,
      gratuity: o.gratuity,
      insurance: o.insurance,
      otherBenefits: o.other_benefits,
    }),
  );
  const sameCurrency = new Set(offers.map((o) => o.currency)).size <= 1;
  const editing = offers.find((o) => o.job_id === selectedJob);
  const jobs = (jobData ?? []).map((j) => ({ id: j.id as string, label: `${j.title} · ${j.company}` }));
  const defaultCurrency = profile?.preferences.currency ?? "INR";

  return (
    <>
      <PageHeader title="Offers" subtitle="Compare offers side by side: what the CTC says, and what you actually take home." />

      {offers.length > 0 && (
        <Card className="mb-6 overflow-x-auto p-0">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="p-4 text-left font-medium text-muted" scope="col">Per year</th>
                {offers.map((o) => (
                  <th key={o.id} className="p-4 text-right align-top" scope="col">
                    <Link href={`/jobs/${o.job_id}`} className="font-semibold hover:underline">{o.jobs?.company ?? "Job"}</Link>
                    <p className="text-xs font-normal text-muted">{o.jobs?.title}</p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SUMMARY.map((line) => (
                <Row key={line.label} line={line} offers={offers} summaries={summaries} compare={sameCurrency && offers.length > 1} strong />
              ))}
              <tr className="border-t border-border">
                <th className="px-4 pt-3 text-left text-xs font-medium uppercase tracking-wide text-muted" colSpan={offers.length + 1} scope="colgroup">Breakdown</th>
              </tr>
              {BREAKDOWN.map((line) => (
                <Row key={line.label} line={line} offers={offers} summaries={summaries} compare={false} />
              ))}
              <tr>
                <th className="px-4 py-2 text-left font-normal text-muted" scope="row">Not regular cash</th>
                {summaries.map((s, i) => (
                  <td key={offers[i]!.id} className="px-4 py-2 text-right tabular-nums">{Math.round(s.nonCashShare * 100)}% of CTC</td>
                ))}
              </tr>
              <tr>
                <th className="px-4 py-2 text-left font-normal text-muted" scope="row">Decide by</th>
                {offers.map((o) => (
                  <td key={o.id} className="px-4 py-2 text-right">
                    {o.deadline ? new Date(`${o.deadline}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-border">
                <td />
                {offers.map((o) => (
                  <td key={o.id} className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Link href={`/offers?job=${o.job_id}`} className="rounded-lg p-1.5 text-muted hover:bg-fg/5 hover:text-fg" aria-label={`Edit ${o.jobs?.company} offer`}>
                        <Pencil className="size-4" aria-hidden />
                      </Link>
                      <form action={deleteOffer.bind(null, o.id)}>
                        <ConfirmSubmit variant="ghost" size="sm" className="text-danger" message="Delete this offer?" aria-label={`Delete ${o.jobs?.company} offer`}>
                          <Trash2 className="size-4" aria-hidden />
                        </ConfirmSubmit>
                      </form>
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          {!sameCurrency && <p className="px-4 pb-4 text-xs text-warning">These offers use different currencies, so the best value isn&apos;t highlighted.</p>}
          {offers.some((o) => o.notes) && (
            <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
              {offers.filter((o) => o.notes).map((o) => (
                <p key={o.id} className="text-xs text-muted"><span className="font-medium text-fg">{o.jobs?.company}:</span> {o.notes}</p>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="p-6">
        <CardTitle className="mb-4 flex items-center gap-2">
          <HandCoins className="size-4" aria-hidden /> {editing ? `Edit ${editing.jobs?.company ?? ""} offer` : "Add an offer"}
        </CardTitle>
        {jobs.length === 0 ? (
          <p className="text-sm text-muted">Save the job first, then add its offer here.</p>
        ) : (
          <OfferForm
            key={editing?.id ?? selectedJob ?? "new"}
            jobs={jobs}
            initial={editing ? toValues(editing) : { jobId: selectedJob, currency: defaultCurrency }}
          />
        )}
      </Card>
    </>
  );
}

function Row({
  line,
  offers,
  summaries,
  compare,
  strong,
}: {
  line: Line;
  offers: OfferRow[];
  summaries: OfferSummary[];
  compare: boolean;
  strong?: boolean;
}) {
  const values = offers.map((o, i) => line.value(o, summaries[i]!));
  const best = compare && line.highlight ? bestIndex(values) : -1;
  return (
    <tr>
      <th className="px-4 py-2 text-left font-normal" scope="row">
        <span className={strong ? "font-medium" : "text-muted"}>{line.label}</span>
        {line.hint && <span className="block text-xs text-muted">{line.hint}</span>}
      </th>
      {values.map((v, i) => (
        <td key={offers[i]!.id} className={cn("px-4 py-2 text-right tabular-nums", strong && "font-medium", i === best && "text-success")}>
          {formatMoney(v, offers[i]!.currency)}
          {i === best && <span className="sr-only"> (best)</span>}
        </td>
      ))}
    </tr>
  );
}
