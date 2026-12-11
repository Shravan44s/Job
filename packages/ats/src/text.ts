import { KNOWN_SKILLS, normalizeSkill, surfaceForms, type ResumeContent } from "@jobpilot/core";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Single-letter / common-word skills need case-sensitive, stricter matching,
 * otherwise "go above and beyond" or "Plan C" would count as skills.
 */
const STRICT: Record<string, RegExp> = {
  c: /(?<![A-Za-z0-9+#])C(?![A-Za-z0-9+#'-])/,
  r: /(?<![A-Za-z0-9])R(?![A-Za-z0-9&'-])/,
  go: /(?<![A-Za-z0-9])(?:Go(?![A-Za-z0-9'-])(?!\s+(?:to|ahead|above|beyond|through|for)\b)|[Gg]olang)/,
};

const patternCache = new Map<string, RegExp[]>();

function patternsFor(skill: string): RegExp[] {
  const cached = patternCache.get(skill);
  if (cached) return cached;
  const strict = STRICT[skill];
  const patterns = strict
    ? [strict]
    : surfaceForms(skill).map(
        (form) => new RegExp(`(?<![a-z0-9])${escapeRegex(form)}(?![a-z0-9+#])`, "i"),
      );
  patternCache.set(skill, patterns);
  return patterns;
}

/** True if `text` mentions the skill (any alias), using word-boundary-safe matching. */
export function mentionsSkill(text: string, skill: string): boolean {
  const canonical = normalizeSkill(skill);
  return patternsFor(canonical).some((p) => p.test(text));
}

/** All known-vocabulary skills mentioned in text, canonical form, in vocabulary order. */
export function findKnownSkills(text: string, extraVocabulary: readonly string[] = []): string[] {
  const vocab = new Set([...KNOWN_SKILLS, ...extraVocabulary.map(normalizeSkill)]);
  return [...vocab].filter((s) => mentionsSkill(text, s));
}

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being
  below between both but by can could did do does doing down during each etc few for from further had
  has have having he her here hers him his how i if in into is it its itself just me more most my no nor
  not now of off on once only or other our ours out over own same she should so some such than that the
  their theirs them then there these they this those through to too under until up very was we were what
  when where which while who whom why will with would you your yours able ability across work working
  team teams role candidate candidates experience experiences years year strong good excellent including
  include includes using use used well within must preferred plus nice required requirements responsibilities
  job company join us looking knowledge skills skill understanding new etc e.g i.e like per day days
  opportunity opportunities based help ensure make build building develop developing support related`
    .split(/\s+/)
    .filter(Boolean),
);

/** Frequent meaningful terms in a JD (unigrams + bigrams), used as soft ATS keywords. */
export function extractKeywords(text: string, limit = 25): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#./\s-]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[-./]+|[-./]+$/g, ""))
    .filter((t) => t.length > 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));

  const counts = new Map<string, number>();
  const bump = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (let i = 0; i < tokens.length; i++) {
    bump(tokens[i]!);
    if (i + 1 < tokens.length) bump(`${tokens[i]} ${tokens[i + 1]}`);
  }

  const ranked = [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([k]) => k);

  // Skip unigrams already covered by a higher-ranked bigram ("machine learning" covers "learning").
  const picked: string[] = [];
  const coveredWords = new Set<string>();
  for (const k of ranked) {
    if (picked.length >= limit) break;
    if (k.includes(" ")) {
      picked.push(k);
      for (const w of k.split(" ")) coveredWords.add(w);
    } else if (!coveredWords.has(k)) {
      picked.push(k);
    }
  }
  return picked;
}

/** Plain-text rendering of a resume — approximately what an ATS extracts from a single-column PDF. */
export function resumeToText(r: ResumeContent): string {
  const lines: string[] = [r.fullName];
  if (r.headline) lines.push(r.headline);
  lines.push([r.contact.email, r.contact.phone, r.contact.location].filter(Boolean).join(" | "));
  for (const l of r.contact.links) lines.push(`${l.label}: ${l.url}`);
  if (r.summary) lines.push("SUMMARY", r.summary);
  if (r.skills.length) lines.push("SKILLS", r.skills.join(", "));
  if (r.experience.length) {
    lines.push("EXPERIENCE");
    for (const e of r.experience) {
      lines.push(`${e.title} — ${e.company} (${e.start} – ${e.end ?? "Present"})`);
      lines.push(...e.bullets.map((b) => `• ${b}`));
    }
  }
  if (r.projects.length) {
    lines.push("PROJECTS");
    for (const p of r.projects) {
      lines.push(p.name, ...p.bullets.map((b) => `• ${b}`));
    }
  }
  if (r.education.length) {
    lines.push("EDUCATION");
    for (const ed of r.education) {
      lines.push(`${ed.degree}${ed.field ? `, ${ed.field}` : ""} — ${ed.institution}`);
    }
  }
  if (r.certifications.length) {
    lines.push("CERTIFICATIONS", ...r.certifications.map((c) => c.name));
  }
  return lines.join("\n");
}
