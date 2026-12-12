import { z } from "zod";
import { LinkSchema, type ProfileInput } from "./schemas";

/**
 * What the AI parser is asked to return when it reads an uploaded resume.
 *
 * Deliberately loose (plain strings, "" when unknown): models are good at reading resumes but not at
 * matching our strict formats, so `normalizeImportedResume` does the cleanup and the profile schema
 * stays the single source of truth for what gets saved.
 */
export const ResumeExtractSchema = z.object({
  fullName: z.string(),
  headline: z.string(),
  email: z.string(),
  phone: z.string(),
  location: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  experience: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      location: z.string(),
      start: z.string(),
      end: z.string(),
      current: z.boolean(),
      bullets: z.array(z.string()),
      skills: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({ name: z.string(), url: z.string(), bullets: z.array(z.string()), skills: z.array(z.string()) }),
  ),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string(),
      field: z.string(),
      start: z.string(),
      end: z.string(),
      grade: z.string(),
    }),
  ),
  certifications: z.array(z.object({ name: z.string(), issuer: z.string(), date: z.string() })),
});
export type ResumeExtract = z.infer<typeof ResumeExtractSchema>;

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};
const PRESENT = /^(present|current|now|ongoing|till date|to date|today)$/i;

/** Turns "Jan 2021", "01/2021", "2021-1", "2021" into "YYYY" / "YYYY-MM". "Present" → "present". */
export function normalizeYearMonth(input: string): string | "present" | undefined {
  const s = input.trim().replace(/[.,]/g, " ").replace(/\s+/g, " ");
  if (!s) return undefined;
  if (PRESENT.test(s)) return "present";
  const pad = (m: number) => (m >= 1 && m <= 12 ? String(m).padStart(2, "0") : undefined);

  let m = s.match(/^(\d{4})[-/ ](\d{1,2})(?:[-/ ]\d{1,2})?$/); // 2021-03, 2021/3, 2021-03-15
  if (m) {
    const mm = pad(Number(m[2]));
    return mm ? `${m[1]}-${mm}` : m[1];
  }
  m = s.match(/^(\d{1,2})[-/ ](\d{4})$/); // 03/2021
  if (m) {
    const mm = pad(Number(m[1]));
    return mm ? `${m[2]}-${mm}` : m[2];
  }
  m = s.match(/^([a-z]+) ?'?(\d{4}|\d{2})$/i); // Mar 2021, March 2021, Mar'21
  if (m) {
    const [, month = "", year = ""] = m;
    const key = month.toLowerCase();
    const mm = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
    const yyyy = year.length === 2 ? `20${year}` : year;
    return mm ? `${yyyy}-${mm}` : undefined;
  }
  m = s.match(/^(\d{4})$/);
  if (m) return m[1];
  return undefined;
}

function clip(s: string | undefined, max: number): string {
  return (s ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();
}
function optClip(s: string | undefined, max: number): string | undefined {
  const v = clip(s, max);
  return v === "" ? undefined : v;
}
function uniq(items: string[], max: number, maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const v = clip(raw.replace(/^\s*[-•*▪●◦]\s*/, ""), maxLen);
    const key = v.toLowerCase();
    if (!v || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** Adds https:// to bare domains and keeps only http(s) URLs the profile schema accepts. */
export function normalizeUrl(input: string): string | undefined {
  let s = input.trim();
  if (!s) return undefined;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, "")}`;
  const ok = LinkSchema.shape.url.safeParse(s);
  return ok.success ? ok.data : undefined;
}

function labelFor(url: string, label: string): string {
  const l = clip(label, 50);
  if (l) return l;
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (host.endsWith("linkedin.com")) return "LinkedIn";
  if (host.endsWith("github.com")) return "GitHub";
  return "Website";
}

function isEmail(s: string) {
  return z.email().safeParse(s).success;
}

let counter = 0;
const defaultId = () => `imp${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * Converts the AI's loose extraction into a profile that passes `ProfileSchema`. Anything that can't be
 * made valid (a role with no start date, a malformed URL) is dropped rather than guessed, and `fallback`
 * fills the required name and email when the resume doesn't have them.
 */
export function normalizeImportedResume(
  raw: ResumeExtract,
  fallback: { fullName?: string; email?: string } = {},
  newId: () => string = defaultId,
): ProfileInput {
  const email = clip(raw.email, 254);
  const date = (s: string) => {
    const d = normalizeYearMonth(s);
    return d === "present" ? undefined : d;
  };

  const links = raw.links
    .map((l) => ({ url: normalizeUrl(l.url), label: l.label }))
    .filter((l): l is { url: string; label: string } => Boolean(l.url))
    .filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i)
    .slice(0, 10)
    .map((l) => ({ label: labelFor(l.url, l.label), url: l.url }));

  const experience = raw.experience
    .map((e) => {
      const start = date(e.start);
      const endRaw = normalizeYearMonth(e.end);
      const end = e.current || endRaw === "present" || endRaw === undefined ? null : endRaw;
      return {
        id: newId(),
        company: clip(e.company, 200),
        title: clip(e.title, 200),
        location: optClip(e.location, 120),
        start: start ?? "",
        end,
        bullets: uniq(e.bullets, 20, 500),
        skills: uniq(e.skills, 40, 60),
      };
    })
    .filter((e) => e.company && e.title && e.start)
    .slice(0, 30);

  const projects = raw.projects
    .map((p) => ({
      id: newId(),
      name: clip(p.name, 200),
      url: normalizeUrl(p.url),
      bullets: uniq(p.bullets, 10, 500),
      skills: uniq(p.skills, 40, 60),
    }))
    .filter((p) => p.name)
    .slice(0, 30);

  const education = raw.education
    .map((e) => {
      const endRaw = normalizeYearMonth(e.end);
      return {
        id: newId(),
        institution: clip(e.institution, 200),
        degree: clip(e.degree, 200),
        field: optClip(e.field, 120),
        start: date(e.start),
        end: endRaw === "present" ? null : endRaw,
        grade: optClip(e.grade, 40),
      };
    })
    .filter((e) => e.institution && e.degree)
    .slice(0, 10);

  const certifications = raw.certifications
    .map((c) => ({ id: newId(), name: clip(c.name, 200), issuer: optClip(c.issuer, 120), date: date(c.date) }))
    .filter((c) => c.name)
    .slice(0, 30);

  return {
    fullName: clip(raw.fullName, 200) || clip(fallback.fullName, 200),
    headline: optClip(raw.headline, 200),
    email: isEmail(email) ? email : (fallback.email ?? ""),
    phone: optClip(raw.phone, 30),
    location: optClip(raw.location, 120),
    summary: optClip(raw.summary, 2000),
    skills: uniq(raw.skills, 150, 60),
    links,
    experience,
    projects,
    education,
    certifications,
  };
}

const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Adds an imported resume to an existing profile without overwriting anything the user already wrote:
 * empty basics are filled, list entries are appended when they aren't already there, skills are unioned.
 */
export function mergeImportedProfile(current: ProfileInput, imported: ProfileInput): ProfileInput {
  const pick = <T extends string | undefined>(a: T, b: T) => (a && a.trim() ? a : b);
  const appendNew = <T>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string) => {
    const have = new Set((a ?? []).map(key));
    return [...(a ?? []), ...(b ?? []).filter((x) => !have.has(key(x)))];
  };
  return {
    ...current,
    fullName: pick(current.fullName, imported.fullName),
    headline: pick(current.headline, imported.headline),
    email: pick(current.email, imported.email),
    phone: pick(current.phone, imported.phone),
    location: pick(current.location, imported.location),
    summary: pick(current.summary, imported.summary),
    skills: uniq([...(current.skills ?? []), ...(imported.skills ?? [])], 150, 60),
    links: appendNew(current.links, imported.links, (l) => l.url.replace(/\/+$/, "").toLowerCase()).slice(0, 10),
    experience: appendNew(current.experience, imported.experience, (e) => `${norm(e.company)}|${norm(e.title)}|${e.start}`),
    projects: appendNew(current.projects, imported.projects, (p) => norm(p.name)),
    education: appendNew(current.education, imported.education, (e) => `${norm(e.institution)}|${norm(e.degree)}`),
    certifications: appendNew(current.certifications, imported.certifications, (c) => norm(c.name)),
  };
}
