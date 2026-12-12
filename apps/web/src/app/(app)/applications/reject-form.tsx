import { REASON_LABEL, REJECTION_REASONS, REJECTION_STAGES, STAGE_LABEL, type ApplicationStatus, type RejectionStage } from "@jobpilot/core";
import { Select } from "@/components/ui/field";
import { PendingButton } from "@/components/pending-button";
import { rejectApplication } from "./actions";

function defaultStage(status: ApplicationStatus, interviews: number): RejectionStage {
  if (status === "offer") return "offer";
  if (status === "interview") return interviews > 1 ? "onsite" : "recruiter_screen";
  return "application";
}

/** Inline "mark rejected" form that records the stage and reason for rejection insights. */
export function RejectForm({
  applicationId,
  status,
  interviews,
  ghosted,
}: {
  applicationId: string;
  status: ApplicationStatus;
  interviews: number;
  ghosted: boolean;
}) {
  return (
    <details className="group w-full">
      <summary className="inline-flex cursor-pointer list-none rounded-lg bg-fg/5 px-2 py-1 text-[11px] text-muted transition hover:bg-fg/10 hover:text-fg">
        {ghosted ? "Close as ghosted…" : "→ Rejected…"}
      </summary>
      <form action={rejectApplication.bind(null, applicationId)} className="mt-2 space-y-2">
        <label className="block text-[11px] text-muted">
          Stage
          <Select name="stage" defaultValue={defaultStage(status, interviews)} className="mt-1 h-8 text-xs">
            {REJECTION_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </Select>
        </label>
        <label className="block text-[11px] text-muted">
          Reason
          <Select name="reason" defaultValue={ghosted ? "no_response" : "unknown"} className="mt-1 h-8 text-xs">
            {REJECTION_REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </Select>
        </label>
        <input
          name="note"
          maxLength={1000}
          placeholder="Feedback (optional)"
          className="h-8 w-full rounded-lg border border-border bg-bg/60 px-2 text-xs"
        />
        <PendingButton size="sm" variant="danger" className="w-full">Mark rejected</PendingButton>
      </form>
    </details>
  );
}
