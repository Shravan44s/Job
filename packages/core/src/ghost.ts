import { hasSalary, type SalaryRange } from "./salary";

export type GhostLevel = "ok" | "caution" | "suspicious";

export interface GhostInput {
  description: string;
  /** When the employer published the posting, if known (imported jobs). */
  postedAt?: string | null;
  salary?: SalaryRange | null;
  applyUrl?: string | null;
  applyEmail?: string | null;
  /** Requirement counts from the parsed JD. */
  mustHaveCount?: number;
  niceToHaveCount?: number;
  /** Other saved jobs with the same company + title: a sign the role is reposted over and over. */
  sameRoleCount?: number;
  now?: Date;
}

export interface GhostSignal {
  code: string;
  message: string;
  weight: number;
}

export interface GhostReport {
  level: GhostLevel;
  score: number;
  ageDays?: number;
  signals: GhostSignal[];
}

const DAY = 86_400_000;

const EVERGREEN = /\b(talent (pool|community|network)|future (opportunities|openings|roles)|general application|evergreen|always (hiring|looking))\b/i;
const SCAM = /\b(registration fee|security deposit|training fee|processing fee|pay (a|the) (fee|deposit)|refundable (fee|deposit)|whats\s?app (only|us|me)|telegram)\b/i;
const FREEMAIL = /@(gmail|yahoo|outlook|hotmail|rediffmail|proton(mail)?)\.(com|in|me)$/i;

/**
 * Heuristic "ghost job" check: flags postings that are stale, reposted, vague or look like scams.
 * It's a warning, not a verdict — every signal says why it fired.
 */
export function assessPosting(input: GhostInput): GhostReport {
  const now = input.now ?? new Date();
  const signals: GhostSignal[] = [];
  const add = (code: string, weight: number, message: string) => signals.push({ code, weight, message });

  let ageDays: number | undefined;
  if (input.postedAt) {
    const t = new Date(input.postedAt).getTime();
    if (!Number.isNaN(t)) {
      ageDays = Math.max(0, Math.floor((now.getTime() - t) / DAY));
      if (ageDays > 60) add("stale", 2, `Posted ${ageDays} days ago — roles open this long are often filled or never real`);
      else if (ageDays > 30) add("old", 1, `Posted ${ageDays} days ago — apply soon or check it's still open`);
    }
  }

  if ((input.sameRoleCount ?? 0) > 0) {
    add("reposted", 1, "You've saved this same role from this company before — it may be reposted on a loop");
  }

  if (!hasSalary(input.salary)) add("no_salary", 1, "No salary range listed");

  const words = input.description.split(/\s+/).filter(Boolean).length;
  if (words < 120) add("short", 1, `Very short description (${words} words)`);
  if (input.mustHaveCount !== undefined && input.mustHaveCount + (input.niceToHaveCount ?? 0) === 0) {
    add("vague", 1, "No concrete skills or requirements found");
  }
  if (EVERGREEN.test(input.description)) {
    add("evergreen", 2, "Reads like a talent-pool or always-open posting, not a specific opening");
  }

  if (!input.applyUrl && !input.applyEmail) add("no_apply", 1, "No link or email to apply through");
  if (input.applyEmail && FREEMAIL.test(input.applyEmail)) {
    add("freemail", 2, "Applications go to a personal email address, not a company domain");
  }
  if (SCAM.test(input.description)) {
    add("scam", 4, "Mentions fees, deposits or chat-app-only contact — common in job scams. Never pay to apply");
  }

  const score = signals.reduce((s, x) => s + x.weight, 0);
  const level: GhostLevel = signals.some((s) => s.code === "scam") || score >= 5 ? "suspicious" : score >= 3 ? "caution" : "ok";
  return { level, score, ageDays, signals };
}
