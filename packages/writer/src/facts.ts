import type { Profile } from "@jobpilot/core";

/** The job fields the writing tools need. */
export interface JobFacts {
  company: string;
  title: string;
  location?: string | null;
  description: string;
}

const range = (start?: string, end?: string | null) => `${start ?? "?"} to ${end === null ? "present" : (end ?? "?")}`;

/**
 * The user's profile as a compact, id-tagged fact sheet. This is the only source of truth the
 * model may draw on, so everything it is allowed to say must be in here.
 */
export function profileFacts(p: Profile): string {
  const lines: string[] = [`Name: ${p.fullName}`];
  if (p.headline) lines.push(`Headline: ${p.headline}`);
  if (p.location) lines.push(`Location: ${p.location}`);
  if (p.summary) lines.push(`Summary: ${p.summary}`);
  if (p.skills.length) lines.push(`Skills: ${p.skills.join(", ")}`);

  if (p.experience.length) {
    lines.push("", "Experience:");
    for (const e of p.experience) {
      lines.push(`- [${e.id}] ${e.title} at ${e.company}${e.location ? `, ${e.location}` : ""} (${range(e.start, e.end)})`);
      for (const b of e.bullets) lines.push(`    * ${b}`);
      if (e.skills.length) lines.push(`    skills: ${e.skills.join(", ")}`);
    }
  }
  if (p.projects.length) {
    lines.push("", "Projects:");
    for (const pr of p.projects) {
      lines.push(`- [${pr.id}] ${pr.name}`);
      for (const b of pr.bullets) lines.push(`    * ${b}`);
      if (pr.skills.length) lines.push(`    skills: ${pr.skills.join(", ")}`);
    }
  }
  if (p.education.length) {
    lines.push("", "Education:");
    for (const ed of p.education) {
      lines.push(
        `- ${ed.degree}${ed.field ? ` in ${ed.field}` : ""}, ${ed.institution}` +
          `${ed.start || ed.end !== undefined ? ` (${range(ed.start, ed.end)})` : ""}${ed.grade ? `, grade ${ed.grade}` : ""}`,
      );
    }
  }
  if (p.certifications.length) {
    lines.push("", "Certifications:");
    for (const c of p.certifications) lines.push(`- ${c.name}${c.issuer ? `, ${c.issuer}` : ""}${c.date ? ` (${c.date})` : ""}`);
  }

  const pref = p.preferences;
  const prefs: string[] = [];
  if (pref.roles.length) prefs.push(`target roles: ${pref.roles.join(", ")}`);
  if (pref.locations.length) prefs.push(`locations: ${pref.locations.join(", ")}`);
  if (pref.remote !== "any") prefs.push(`work mode: ${pref.remote}`);
  if (pref.minSalary !== undefined) prefs.push(`minimum salary: ${pref.minSalary} ${pref.currency}`);
  if (pref.noticePeriodDays !== undefined) prefs.push(`notice period: ${pref.noticePeriodDays} days`);
  if (prefs.length) lines.push("", `Preferences: ${prefs.join("; ")}`);

  const years = experienceYears(p);
  if (years !== undefined) lines.push(`Total professional experience: about ${years} years (computed from the dates above)`);
  return lines.join("\n");
}

/** Job posting wrapped as untrusted data. */
export function jobFacts(job: JobFacts): string {
  return [
    `Role: ${job.title}`,
    `Company: ${job.company}`,
    job.location ? `Location: ${job.location}` : "",
    "<job_description>",
    job.description.slice(0, 20_000),
    "</job_description>",
  ]
    .filter(Boolean)
    .join("\n");
}

function monthIndex(ym: string): number {
  const [y, m] = ym.split("-");
  return Number(y) * 12 + (m ? Number(m) - 1 : 0);
}

/** Whole years between the earliest start and the latest end (or now). */
export function experienceYears(p: Profile, now = new Date()): number | undefined {
  if (!p.experience.length) return undefined;
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  const start = Math.min(...p.experience.map((e) => monthIndex(e.start)));
  const end = Math.max(...p.experience.map((e) => (e.end ? monthIndex(e.end) : nowIdx)));
  return Math.max(0, Math.floor((end - start) / 12));
}

/** Whole years in each role, for checking "N years at X" claims. */
export function roleYears(p: Profile, now = new Date()): number[] {
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  return p.experience.map((e) => {
    const months = (e.end ? monthIndex(e.end) : nowIdx) - monthIndex(e.start);
    return Math.max(0, Math.floor(months / 12));
  });
}
