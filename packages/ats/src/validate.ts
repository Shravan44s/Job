import { normalizeSkill, type Profile, type ResumeContent } from "@jobpilot/core";
import { findKnownSkills, mentionsSkill } from "./text";

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

/** Numbers as written ("40%", "1.5", "10k", "3x"), normalized for comparison. */
function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[.,]\d+)?\s?(?:%|k|m|x|\+)?/gi) ?? []).map((n) =>
    n.toLowerCase().replace(/[\s,]/g, ""),
  );
}

function profileText(p: Profile): string {
  return [
    p.summary,
    p.headline,
    p.skills.join(", "),
    ...p.experience.flatMap((e) => [e.title, ...e.bullets, e.skills.join(", ")]),
    ...p.projects.flatMap((pr) => [pr.name, ...pr.bullets, pr.skills.join(", ")]),
    ...p.education.map((e) => [e.degree, e.field, e.institution, e.grade].filter(Boolean).join(" ")),
    ...p.certifications.map((c) => c.name),
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Guardrail: a tailored resume may reword and reorder, but must not invent facts.
 * Checks identity, employers/titles/dates, skills (listed or mentioned in text) and numeric claims
 * (bullets and summary) against the master profile.
 */
export function validateTailoring(profile: Profile, resume: ResumeContent): ValidationResult {
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (resume.fullName.trim() !== profile.fullName.trim()) add("fullName", "Name differs from profile");
  if (resume.contact.email.toLowerCase() !== profile.email.toLowerCase())
    add("contact.email", "Email differs from profile");

  const expById = new Map(profile.experience.map((e) => [e.id, e]));
  resume.experience.forEach((e, i) => {
    const src = expById.get(e.id);
    const path = `experience[${i}]`;
    if (!src) return add(path, `Experience "${e.company}" is not in your profile`);
    if (e.company !== src.company) add(`${path}.company`, "Company name was changed");
    if (e.title !== src.title) add(`${path}.title`, "Job title was changed");
    if (e.start !== src.start || e.end !== src.end) add(`${path}.dates`, "Employment dates were changed");
    const allowedNums = new Set(numbersIn(src.bullets.join(" ")));
    e.bullets.forEach((b, j) => {
      for (const n of numbersIn(b)) {
        if (!allowedNums.has(n)) add(`${path}.bullets[${j}]`, `Metric "${n}" does not appear in your original bullets`);
      }
    });
  });

  const projById = new Map(profile.projects.map((p) => [p.id, p]));
  resume.projects.forEach((p, i) => {
    const src = projById.get(p.id);
    const path = `projects[${i}]`;
    if (!src) return add(path, `Project "${p.name}" is not in your profile`);
    if (p.name !== src.name) add(`${path}.name`, "Project name was changed");
    const allowedNums = new Set(numbersIn(src.bullets.join(" ")));
    p.bullets.forEach((b, j) => {
      for (const n of numbersIn(b)) {
        if (!allowedNums.has(n)) add(`${path}.bullets[${j}]`, `Metric "${n}" does not appear in your original bullets`);
      }
    });
  });

  const eduIds = new Set(profile.education.map((e) => e.id));
  resume.education.forEach((e, i) => {
    if (!eduIds.has(e.id)) add(`education[${i}]`, `Education "${e.institution}" is not in your profile`);
  });
  const certIds = new Set(profile.certifications.map((c) => c.id));
  resume.certifications.forEach((c, i) => {
    if (!certIds.has(c.id)) add(`certifications[${i}]`, `Certification "${c.name}" is not in your profile`);
  });

  const declared = new Set(
    [...profile.skills, ...profile.experience.flatMap((e) => e.skills), ...profile.projects.flatMap((p) => p.skills)].map(
      normalizeSkill,
    ),
  );
  const fullText = profileText(profile);
  resume.skills.forEach((s, i) => {
    if (!declared.has(normalizeSkill(s)) && !mentionsSkill(fullText, s)) {
      add(`skills[${i}]`, `Skill "${s}" is not backed by your profile`);
    }
  });

  // Free text (summary and bullets) may only mention skills the profile backs.
  const backed = (skill: string) => declared.has(normalizeSkill(skill)) || mentionsSkill(fullText, skill);
  const checkMentions = (path: string, text: string) => {
    for (const s of findKnownSkills(text)) {
      if (!backed(s)) add(path, `Mentions "${s}", which is not in your profile`);
    }
  };
  if (resume.summary) {
    checkMentions("summary", resume.summary);
    const allowedNums = new Set(numbersIn(fullText));
    for (const n of numbersIn(resume.summary)) {
      if (!allowedNums.has(n)) add("summary", `Number "${n}" in the summary does not appear in your profile`);
    }
  }
  resume.experience.forEach((e, i) => e.bullets.forEach((b, j) => checkMentions(`experience[${i}].bullets[${j}]`, b)));
  resume.projects.forEach((p, i) => p.bullets.forEach((b, j) => checkMentions(`projects[${i}].bullets[${j}]`, b)));

  return { ok: issues.length === 0, issues };
}
