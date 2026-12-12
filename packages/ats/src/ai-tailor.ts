import { z } from "zod";
import type { ParsedJD, Profile, ResumeContent } from "@jobpilot/core";
import { profileToResume } from "./baseline";
import { validateTailoring, type ValidationIssue, type ValidationResult } from "./validate";

/**
 * AI tailoring (provider-agnostic). The model never writes a whole resume: it returns a small
 * "draft" (summary, skill order, rewritten bullets and project order, keyed by profile ids).
 * We merge that draft into the profile ourselves, so identity, employers, titles, dates,
 * education and certifications always come from the profile. The merged resume must then pass
 * the same `validateTailoring` guardrail as the deterministic tailor.
 */

const DraftEntrySchema = z.object({
  id: z.string().min(1),
  bullets: z.array(z.string().trim().min(1).max(500)).max(20),
});

export const AiTailorDraftSchema = z.object({
  summary: z.string().trim().max(1200).nullable(),
  skills: z.array(z.string().trim().min(1).max(60)).max(60),
  experience: z.array(DraftEntrySchema),
  projects: z.array(DraftEntrySchema),
});
export type AiTailorDraft = z.infer<typeof AiTailorDraftSchema>;

const entryJsonSchema = {
  type: "object",
  properties: {
    id: { type: "string", description: "The id of the entry, copied exactly from the profile." },
    bullets: { type: "array", items: { type: "string" } },
  },
  required: ["id", "bullets"],
  additionalProperties: false,
} as const;

/** JSON schema for structured outputs (mirrors AiTailorDraftSchema). */
export const AI_TAILOR_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      anyOf: [{ type: "string" }, { type: "null" }],
      description: "Rewritten professional summary, or null to keep the original.",
    },
    skills: { type: "array", items: { type: "string" }, description: "Skills to list, most relevant first." },
    experience: { type: "array", items: entryJsonSchema },
    projects: { type: "array", items: entryJsonSchema, description: "Projects in the order to show them." },
  },
  required: ["summary", "skills", "experience", "projects"],
  additionalProperties: false,
} as const;

export const AI_TAILOR_SYSTEM_PROMPT = `You tailor resumes to job descriptions for an applicant-tracking-system (ATS) friendly resume builder.

You receive the candidate's profile (their master career record, as JSON) and a job description. Return a draft that helps this resume pass ATS screening and read well to a recruiter for this specific job.

The resume must stay truthful. A validator checks your draft against the profile and rejects it if you break any of these rules, so follow them exactly:
- Use only facts that are in the profile. Never invent employers, projects, degrees, certifications, responsibilities, tools or results.
- Skills: list only skills the profile already declares or that its bullets clearly show. Put the skills the job asks for first. Never add a skill just because the job wants it, even a closely related one.
- Numbers: every number in a bullet (percentages, counts, amounts, durations) must already appear in that same entry's original bullets. Do not round, combine, estimate or add numbers. In the summary, use only numbers that appear somewhere in the profile.
- Bullets: reword them to lead with impact and to use the job's terminology where it truthfully applies. You may merge or drop weak bullets, and order them most relevant first. Keep each bullet to one or two lines.
- Entries: refer to experience and project entries by their exact "id" from the profile. Do not rename them; names, titles and dates are filled in from the profile.
- Projects: list them most relevant first. You may leave out projects that are irrelevant to the job.
- Summary: two or three sentences, aimed at this role, built only from the profile. Return null if the profile has no summary and there is not enough to write one honestly.

If the candidate lacks something the job requires, leave it out; do not paper over gaps.`;

export interface TailorPrompt {
  system: string;
  user: string;
}

/** Profile fields the model may use, without contact details it doesn't need. */
function profileForPrompt(p: Profile) {
  return {
    headline: p.headline,
    summary: p.summary,
    skills: p.skills,
    experience: p.experience.map((e) => ({
      id: e.id,
      company: e.company,
      title: e.title,
      start: e.start,
      end: e.end ?? "present",
      bullets: e.bullets,
      skills: e.skills,
    })),
    projects: p.projects.map((pr) => ({ id: pr.id, name: pr.name, bullets: pr.bullets, skills: pr.skills })),
    education: p.education.map((e) => ({ institution: e.institution, degree: e.degree, field: e.field })),
    certifications: p.certifications.map((c) => c.name),
  };
}

export function buildTailorPrompt(
  profile: Profile,
  jd: ParsedJD,
  jobDescription: string,
  feedback: readonly ValidationIssue[] = [],
): TailorPrompt {
  const parts = [
    `<profile>\n${JSON.stringify(profileForPrompt(profile), null, 2)}\n</profile>`,
    `<job_description>\n${jobDescription}\n</job_description>`,
    `<parsed_requirements>\nRequired skills: ${jd.mustHave.join(", ") || "none detected"}\nNice to have: ${
      jd.niceToHave.join(", ") || "none detected"
    }\nKeywords: ${jd.keywords.join(", ") || "none detected"}\n</parsed_requirements>`,
  ];
  if (feedback.length > 0) {
    parts.push(
      `<validator_feedback>\nYour previous draft was rejected for these reasons. Fix every one; when in doubt, keep the original wording.\n${feedback
        .map((i) => `- ${i.path}: ${i.message}`)
        .join("\n")}\n</validator_feedback>`,
    );
  }
  parts.push("Return the tailored draft.");
  return { system: AI_TAILOR_SYSTEM_PROMPT, user: parts.join("\n\n") };
}

/**
 * Merge a model draft into the profile. Experience keeps the profile's (reverse-chronological)
 * order and every role stays on the resume; a role the draft omits keeps its original bullets.
 * Ids the profile doesn't have are reported as issues rather than silently dropped.
 */
export function applyDraft(profile: Profile, draft: AiTailorDraft): { content: ResumeContent; issues: ValidationIssue[] } {
  const base = profileToResume(profile);
  const issues: ValidationIssue[] = [];

  const expDraft = new Map<string, string[]>();
  draft.experience.forEach((e, i) => {
    if (!profile.experience.some((x) => x.id === e.id)) {
      issues.push({ path: `experience[${i}]`, message: `Experience id "${e.id}" is not in your profile` });
    } else if (e.bullets.length > 0) {
      expDraft.set(e.id, e.bullets);
    }
  });

  const projById = new Map(base.projects.map((p) => [p.id, p]));
  const projects: ResumeContent["projects"] = [];
  const seenProj = new Set<string>();
  draft.projects.forEach((p, i) => {
    const src = projById.get(p.id);
    if (!src) {
      issues.push({ path: `projects[${i}]`, message: `Project id "${p.id}" is not in your profile` });
      return;
    }
    if (seenProj.has(p.id)) return;
    seenProj.add(p.id);
    projects.push({ ...src, bullets: p.bullets.length > 0 ? p.bullets : src.bullets });
  });

  const seenSkill = new Set<string>();
  const skills = draft.skills.filter((s) => {
    const k = s.toLowerCase();
    if (seenSkill.has(k)) return false;
    seenSkill.add(k);
    return true;
  });

  const content: ResumeContent = {
    ...base,
    summary: draft.summary ?? base.summary,
    skills: skills.length > 0 ? skills : base.skills,
    experience: base.experience.map((e) => ({ ...e, bullets: expDraft.get(e.id) ?? e.bullets })),
    projects,
  };
  return { content, issues };
}

/** Calls the model with a prompt and returns its parsed JSON output. */
export type TailorCompleter = (prompt: TailorPrompt) => Promise<unknown>;

export interface AiTailorResult {
  /** The validated resume, or null if no attempt passed the guardrail. */
  content: ResumeContent | null;
  attempts: number;
  /** Validation of the last attempt (ok when `content` is set). */
  validation: ValidationResult;
}

/**
 * Ask the model for a draft, merge it, and validate it. If the guardrail rejects it, the issues
 * are sent back for one more try (by default); after that the caller should fall back.
 * Errors from `complete` (network, refusal, malformed output) propagate to the caller.
 */
export async function aiTailor(opts: {
  profile: Profile;
  jd: ParsedJD;
  jobDescription: string;
  complete: TailorCompleter;
  maxAttempts?: number;
}): Promise<AiTailorResult> {
  const { profile, jd, jobDescription, complete, maxAttempts = 2 } = opts;
  let feedback: ValidationIssue[] = [];
  let validation: ValidationResult = { ok: false, issues: [] };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const raw = await complete(buildTailorPrompt(profile, jd, jobDescription, feedback));
    const parsed = AiTailorDraftSchema.safeParse(raw);
    if (!parsed.success) {
      feedback = [{ path: "draft", message: "Output did not match the required JSON shape" }];
      validation = { ok: false, issues: feedback };
      continue;
    }
    const { content, issues } = applyDraft(profile, parsed.data);
    const checked = validateTailoring(profile, content);
    validation = { ok: checked.ok && issues.length === 0, issues: [...issues, ...checked.issues] };
    if (validation.ok) return { content, attempts: attempt, validation };
    feedback = validation.issues;
  }
  return { content: null, attempts: maxAttempts, validation };
}
