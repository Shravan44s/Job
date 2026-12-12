"use client";
import { useActionState } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { saveOffer, type OfferState } from "./actions";

export type OfferValues = {
  jobId: string;
  currency: string;
  base: number;
  variable: number;
  variablePayout: number;
  joiningBonus: number;
  equityAnnual: number;
  employerPf: number;
  gratuity: number;
  insurance: number;
  otherBenefits: number;
  deadline: string | null;
  notes: string | null;
};

const MONEY: { name: keyof OfferValues; label: string; hint?: string }[] = [
  { name: "base", label: "Fixed / base salary", hint: "Everything paid monthly: basic, HRA, special allowance…" },
  { name: "variable", label: "Variable / bonus (target)" },
  { name: "joiningBonus", label: "Joining bonus", hint: "One-time; check the clawback period" },
  { name: "equityAnnual", label: "ESOPs / RSUs per year", hint: "Grant value ÷ vesting years" },
  { name: "employerPf", label: "Employer PF", hint: "Usually 12% of basic" },
  { name: "gratuity", label: "Gratuity", hint: "≈4.81% of basic; paid only after 5 years" },
  { name: "insurance", label: "Insurance", hint: "Health / life premiums the employer counts in CTC" },
  { name: "otherBenefits", label: "Other benefits", hint: "Meal cards, allowances, perks in CTC" },
];

export function OfferForm({
  jobs,
  initial,
}: {
  jobs: { id: string; label: string }[];
  initial: Partial<OfferValues> & { currency: string };
}) {
  const [state, action, pending] = useActionState<OfferState, FormData>(saveOffer, {});
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Job" error={err.jobId}>
          <Select name="jobId" required defaultValue={initial.jobId ?? ""}>
            <option value="" disabled>Choose a job…</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
          </Select>
        </Field>
        <Field label="Currency" error={err.currency}>
          <Input name="currency" maxLength={3} className="uppercase" defaultValue={initial.currency} required />
        </Field>
      </div>
      <p className="text-xs text-muted">All amounts are per year. Leave anything that isn&apos;t in the offer at 0.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {MONEY.map((m) => (
          <Field key={m.name} label={m.label} hint={m.hint} error={err[m.name]}>
            <Input name={m.name} inputMode="numeric" defaultValue={String(initial[m.name] ?? (m.name === "base" ? "" : 0))} required={m.name === "base"} />
          </Field>
        ))}
        <Field label="Expected variable payout (%)" hint="What the company actually paid out last year, if you know it" error={err.variablePayout}>
          <Input name="variablePayout" type="number" min={0} max={200} defaultValue={initial.variablePayout ?? 100} />
        </Field>
        <Field label="Decision deadline" error={err.deadline}>
          <Input name="deadline" type="date" defaultValue={initial.deadline ?? ""} />
        </Field>
      </div>
      <Field label="Notes" error={err.notes}>
        <Textarea name="notes" maxLength={2000} rows={3} defaultValue={initial.notes ?? ""} placeholder="Notice period buyout, relocation, WFH policy…" />
      </Field>
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
        Save offer
      </Button>
    </form>
  );
}
