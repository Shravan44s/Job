import { assessPosting, ParsedJDSchema, type GhostReport, type SalaryRange } from "@jobpilot/core";

/** Job columns needed for the ghost-job check and pay display. */
export const INTAKE_COLUMNS =
  "company, title, description, apply_url, apply_email, parsed, posted_at, salary_min, salary_max, salary_currency, salary_period, skipped_at";

export type IntakeRow = {
  company: string;
  title: string;
  description: string;
  apply_url: string | null;
  apply_email: string | null;
  parsed: unknown;
  posted_at: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "year" | "month" | "hour" | null;
  skipped_at: string | null;
};

export function salaryOf(j: IntakeRow): SalaryRange {
  return { min: j.salary_min, max: j.salary_max, currency: j.salary_currency, period: j.salary_period };
}

/** Same company + title, ignoring case and punctuation: used to spot reposted roles. */
export function roleKey(j: Pick<IntakeRow, "company" | "title">): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `${norm(j.company)}|${norm(j.title)}`;
}

export function ghostCheck(j: IntakeRow, sameRoleCount: number): GhostReport {
  const parsed = ParsedJDSchema.safeParse(j.parsed);
  return assessPosting({
    description: j.description,
    postedAt: j.posted_at,
    salary: salaryOf(j),
    applyUrl: j.apply_url,
    applyEmail: j.apply_email,
    mustHaveCount: parsed.success ? parsed.data.mustHave.length : undefined,
    niceToHaveCount: parsed.success ? parsed.data.niceToHave.length : undefined,
    sameRoleCount,
  });
}

export const GHOST_META = {
  ok: { label: "Looks genuine", tone: "success" },
  caution: { label: "Some ghost-job signs", tone: "warning" },
  suspicious: { label: "Likely ghost or scam", tone: "danger" },
} as const;
