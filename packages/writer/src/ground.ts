import { normalizeSkill, type Profile } from "@jobpilot/core";
import { findKnownSkills, mentionsSkill } from "@jobpilot/ats";
import { experienceYears, roleYears } from "./facts";

export interface GroundingIssue {
  kind: "number" | "skill" | "source";
  value: string;
  message: string;
}

export interface GroundingResult {
  ok: boolean;
  issues: GroundingIssue[];
}

export interface GroundingOptions {
  /** Extra text whose facts may be repeated, such as a contact's details or the user's own notes. */
  allowedText?: string;
  now?: Date;
}

/** Numbers as written ("40%", "1.5", "10k", "3x", "5+"), normalized for comparison. */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[.,]\d+)?\s?(?:%|k|m|x|\+)?/gi) ?? []).map((n) =>
    n.toLowerCase().replace(/[\s,]/g, "").replace(/\+$/, ""),
  );
}

/** Text in [square brackets] is a placeholder for the user to fill in, not a claim. */
export function stripPlaceholders(text: string): string {
  return text.replace(/\[[^\]\n]{0,120}\]/g, " ");
}

export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(/\[([^\]\n]{1,120})\]/g)].map((m) => m[1]!.trim());
}

function profileText(p: Profile): string {
  return [
    p.fullName,
    p.headline,
    p.summary,
    p.location,
    p.skills.join(", "),
    ...p.experience.flatMap((e) => [e.company, e.title, e.location, e.start, e.end, ...e.bullets, e.skills.join(", ")]),
    ...p.projects.flatMap((pr) => [pr.name, ...pr.bullets, pr.skills.join(", ")]),
    ...p.education.flatMap((ed) => [ed.institution, ed.degree, ed.field, ed.start, ed.end, ed.grade]),
    ...p.certifications.flatMap((c) => [c.name, c.issuer, c.date]),
    p.preferences.minSalary?.toString(),
    p.preferences.noticePeriodDays?.toString(),
  ]
    .filter((x): x is string => typeof x === "string" && x.length > 0)
    .join("\n");
}

/**
 * Honesty guardrail for free text (cover letters, answers, messages, LinkedIn copy).
 * Every number must come from the profile (or derived years of experience), and every
 * recognised skill must be one the profile backs. Bracketed placeholders are ignored.
 */
export function checkGrounding(text: string, profile: Profile, opts: GroundingOptions = {}): GroundingResult {
  const issues: GroundingIssue[] = [];
  const claim = stripPlaceholders(text);
  const source = `${profileText(profile)}\n${opts.allowedText ?? ""}`;

  const allowed = new Set(numbersIn(source));
  const years = experienceYears(profile, opts.now);
  if (years !== undefined) {
    allowed.add(String(years));
    if (years > 0) allowed.add(String(years - 1)); // "over N years" phrasing rounds down
  }
  for (const y of roleYears(profile, opts.now)) allowed.add(String(y));

  const seenNums = new Set<string>();
  for (const n of numbersIn(claim)) {
    if (allowed.has(n) || seenNums.has(n)) continue;
    // Single digits 1-3 are usually counts in prose ("2 teams" is still checked if over 3).
    if (/^[1-3]$/.test(n)) continue;
    seenNums.add(n);
    issues.push({ kind: "number", value: n, message: `"${n}" is not in your profile` });
  }

  const declared = new Set(
    [...profile.skills, ...profile.experience.flatMap((e) => e.skills), ...profile.projects.flatMap((p) => p.skills)].map(
      normalizeSkill,
    ),
  );
  for (const skill of findKnownSkills(claim)) {
    if (declared.has(skill) || mentionsSkill(source, skill)) continue;
    issues.push({ kind: "skill", value: skill, message: `Skill "${skill}" is not backed by your profile` });
  }

  return { ok: issues.length === 0, issues };
}

export function mergeGrounding(...results: GroundingResult[]): GroundingResult {
  const seen = new Set<string>();
  const issues = results
    .flatMap((r) => r.issues)
    .filter((i) => {
      const key = `${i.kind}:${i.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return { ok: issues.length === 0, issues };
}
