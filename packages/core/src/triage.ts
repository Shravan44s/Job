import type { GhostLevel } from "./ghost";
import { annualTop, type SalaryRange } from "./salary";

export type TriageVerdict = "apply" | "maybe" | "skip" | "unscored";

export interface TriageInput {
  /** Tailored ATS match score (0–100), null when no resume has been tailored yet. */
  atsScore: number | null;
  missingMustHave: string[];
  ghost: GhostLevel;
  salary?: SalaryRange | null;
  /** The user's minimum expected annual salary, from profile preferences. */
  minSalary?: number | null;
  minSalaryCurrency?: string | null;
}

export interface TriageResult {
  verdict: TriageVerdict;
  /** Sort key, higher is better. */
  rank: number;
  reasons: string[];
}

/**
 * "Should I apply?" — ranks a saved job from the existing ATS match, the required skills still
 * missing, the ghost-job check and the advertised pay versus the user's expectation.
 */
export function triageJob(input: TriageInput): TriageResult {
  const reasons: string[] = [];
  if (input.atsScore == null) {
    return { verdict: "unscored", rank: -1, reasons: ["Not scored yet — complete your profile and tailor a resume"] };
  }

  let rank = input.atsScore;
  const missing = input.missingMustHave.length;
  if (missing > 0) {
    rank -= Math.min(30, missing * 8);
    reasons.push(`Missing ${missing} required skill${missing === 1 ? "" : "s"}: ${input.missingMustHave.slice(0, 4).join(", ")}${missing > 4 ? "…" : ""}`);
  } else {
    reasons.push("You have every required skill");
  }

  if (input.ghost === "caution") {
    rank -= 10;
    reasons.push("Posting shows some ghost-job signs");
  } else if (input.ghost === "suspicious") {
    rank -= 35;
    reasons.push("Posting looks stale or suspicious");
  }

  const top = input.salary ? annualTop(input.salary) : undefined;
  const sameCurrency = !input.salary?.currency || !input.minSalaryCurrency || input.salary.currency === input.minSalaryCurrency;
  if (top !== undefined && input.minSalary && sameCurrency) {
    if (top < input.minSalary) {
      rank -= 15;
      reasons.push("Pay range tops out below your expected salary");
    } else {
      rank += 5;
      reasons.push("Pay range meets your expected salary");
    }
  }

  rank = Math.round(rank);
  const verdict: TriageVerdict =
    input.ghost === "suspicious" || rank < 45 ? "skip" : rank >= 70 && missing <= 1 ? "apply" : "maybe";
  reasons.unshift(`${input.atsScore}% ATS match`);
  return { verdict, rank, reasons };
}
