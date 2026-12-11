import type { ParsedJD, ResumeContent } from "@jobpilot/core";
import { mentionsSkill, resumeToText } from "./text";

export interface AtsBreakdown {
  /** Each component is 0–100. */
  mustHave: number;
  niceToHave: number;
  keywords: number;
  sections: number;
  formatting: number;
}

export interface AtsResult {
  /** Weighted total, 0–100 (integer). */
  score: number;
  breakdown: AtsBreakdown;
  matchedSkills: string[];
  missingMustHave: string[];
  missingNiceToHave: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  warnings: string[];
}

const WEIGHTS = { mustHave: 45, niceToHave: 15, keywords: 15, sections: 15, formatting: 10 } as const;

function coverage<T>(items: readonly T[], has: (t: T) => boolean): { ratio: number; hit: T[]; miss: T[] } {
  const hit: T[] = [];
  const miss: T[] = [];
  for (const it of items) (has(it) ? hit : miss).push(it);
  return { ratio: items.length ? hit.length / items.length : 1, hit, miss };
}

function sectionScore(r: ResumeContent, warnings: string[]): number {
  const checks: [boolean, string][] = [
    [Boolean(r.contact.email), "Missing email address"],
    [Boolean(r.contact.phone), "Missing phone number"],
    [Boolean(r.summary && r.summary.length >= 40), "Add a 2–3 line professional summary"],
    [r.skills.length >= 5, "List at least 5 relevant skills in a Skills section"],
    [r.experience.length > 0 || r.projects.length > 0, "Add work experience or projects"],
    [r.education.length > 0, "Add an Education section"],
  ];
  let ok = 0;
  for (const [pass, msg] of checks) {
    if (pass) ok++;
    else warnings.push(msg);
  }
  return (ok / checks.length) * 100;
}

function formattingScore(r: ResumeContent, text: string, warnings: string[]): number {
  const bullets = [...r.experience.flatMap((e) => e.bullets), ...r.projects.flatMap((p) => p.bullets)];
  let score = 100;

  const words = text.split(/\s+/).filter(Boolean).length;
  if (words < 200) {
    score -= 25;
    warnings.push(`Resume is short (${words} words); aim for 350–900`);
  } else if (words > 1100) {
    score -= 20;
    warnings.push(`Resume is long (${words} words); trim to stay within 1–2 pages`);
  }

  if (bullets.length) {
    const quantified = bullets.filter((b) => /\d/.test(b)).length / bullets.length;
    if (quantified < 0.3) {
      score -= 25;
      warnings.push("Quantify more achievements (numbers, %, scale) — under 30% of bullets have metrics");
    }
    const longOnes = bullets.filter((b) => b.split(/\s+/).length > 40).length;
    if (longOnes > 0) {
      score -= Math.min(20, longOnes * 5);
      warnings.push(`${longOnes} bullet(s) exceed 40 words; keep bullets to 1–2 lines`);
    }
  }

  // Characters that commonly break ATS text extraction.
  if (/[─-◿✀-➿-]|[\u{1F300}-\u{1FAFF}]/u.test(text.replace(/•/g, ""))) {
    score -= 15;
    warnings.push("Remove icons/emoji/special symbols — many ATS parsers drop or garble them");
  }
  return Math.max(0, score);
}

/**
 * Deterministic ATS-style score for a resume against a parsed JD.
 * Mirrors what keyword-based scanners look for: required-skill coverage, keyword coverage,
 * standard sections and parse-safe formatting.
 */
export function scoreResume(resume: ResumeContent, jd: ParsedJD): AtsResult {
  const text = resumeToText(resume);
  const lower = text.toLowerCase();
  const warnings: string[] = [];

  const must = coverage(jd.mustHave, (s) => mentionsSkill(text, s));
  const nice = coverage(jd.niceToHave, (s) => mentionsSkill(text, s));
  const kw = coverage(jd.keywords, (k) => lower.includes(k.toLowerCase()));

  const breakdown: AtsBreakdown = {
    mustHave: must.ratio * 100,
    niceToHave: nice.ratio * 100,
    keywords: kw.ratio * 100,
    sections: sectionScore(resume, warnings),
    formatting: formattingScore(resume, text, warnings),
  };

  const total = (Object.keys(WEIGHTS) as (keyof AtsBreakdown)[]).reduce(
    (sum, k) => sum + (breakdown[k] * WEIGHTS[k]) / 100,
    0,
  );

  if (must.miss.length) {
    warnings.unshift(`Missing required skills: ${must.miss.join(", ")}`);
  }

  return {
    score: Math.round(total),
    breakdown: Object.fromEntries(
      Object.entries(breakdown).map(([k, v]) => [k, Math.round(v)]),
    ) as unknown as AtsBreakdown,
    matchedSkills: [...must.hit, ...nice.hit],
    missingMustHave: must.miss,
    missingNiceToHave: nice.miss,
    matchedKeywords: kw.hit,
    missingKeywords: kw.miss,
    warnings,
  };
}
