import type { ParsedJD, Profile, ResumeContent } from "@jobpilot/core";
import { normalizeSkill } from "@jobpilot/core";
import { mentionsSkill } from "./text";

/** Untailored resume: the profile rendered as-is. */
export function profileToResume(p: Profile): ResumeContent {
  return {
    fullName: p.fullName,
    headline: p.headline,
    contact: { email: p.email, phone: p.phone, location: p.location, links: p.links },
    summary: p.summary,
    skills: [...p.skills],
    experience: p.experience.map(({ skills: _s, ...e }) => ({ ...e, bullets: [...e.bullets] })),
    projects: p.projects.map(({ skills: _s, ...pr }) => ({ ...pr, bullets: [...pr.bullets] })),
    education: [...p.education],
    certifications: [...p.certifications],
  };
}

function relevance(text: string, jd: ParsedJD): number {
  let s = 0;
  for (const k of jd.mustHave) if (mentionsSkill(text, k)) s += 3;
  for (const k of jd.niceToHave) if (mentionsSkill(text, k)) s += 1;
  const lower = text.toLowerCase();
  for (const k of jd.keywords) if (lower.includes(k)) s += 0.5;
  return s;
}

/** Stable sort by descending score (keeps original order on ties). */
function rank<T>(items: readonly T[], score: (t: T) => number): T[] {
  return items
    .map((item, i) => ({ item, i, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}

/**
 * Deterministic, fact-preserving tailoring (no AI needed):
 * - surfaces JD-relevant skills first, including skills evidenced in experience but missing from the Skills list
 * - orders bullets inside each role by JD relevance
 * - orders projects by relevance; experience stays reverse-chronological (recruiters expect it)
 * It never adds content that isn't in the profile, so it always passes validateTailoring.
 */
export function heuristicTailor(p: Profile, jd: ParsedJD, maxSkills = 25): ResumeContent {
  const base = profileToResume(p);

  const evidenced = [...p.skills, ...p.experience.flatMap((e) => e.skills), ...p.projects.flatMap((pr) => pr.skills)];
  const seen = new Set<string>();
  const unique = evidenced.filter((s) => {
    const k = normalizeSkill(s);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const wanted = new Set([...jd.mustHave, ...jd.niceToHave].map(normalizeSkill));
  const skills = rank(unique, (s) => (wanted.has(normalizeSkill(s)) ? (jd.mustHave.includes(normalizeSkill(s)) ? 2 : 1) : 0)).slice(
    0,
    maxSkills,
  );

  return {
    ...base,
    skills,
    experience: base.experience.map((e) => ({ ...e, bullets: rank(e.bullets, (b) => relevance(b, jd)) })),
    projects: rank(
      base.projects.map((pr) => ({ ...pr, bullets: rank(pr.bullets, (b) => relevance(b, jd)) })),
      (pr) => relevance([pr.name, ...pr.bullets].join(" "), jd),
    ),
  };
}
