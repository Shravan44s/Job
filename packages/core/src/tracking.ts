import { z } from "zod";
import type { ApplicationStatus } from "./schemas";

const DAY = 86_400_000;

/** Nudge the employer this many days after applying (and after each previous follow-up). */
export const FOLLOW_UP_AFTER_DAYS = 7;
/** An application with no reply for this long is treated as ghosted. */
export const GHOSTED_AFTER_DAYS = 21;
/** Stop suggesting follow-ups after this many. */
export const MAX_FOLLOW_UPS = 2;

// ---------------------------------------------------------------------------
// Input schemas for the tracking forms
// ---------------------------------------------------------------------------

export const INTERVIEW_KINDS = ["phone", "video", "onsite", "technical", "hr", "other"] as const;
export const INTERVIEW_OUTCOMES = ["pending", "passed", "failed", "cancelled"] as const;
export const REJECTION_STAGES = ["application", "recruiter_screen", "technical", "onsite", "final", "offer"] as const;
export const REJECTION_REASONS = [
  "no_response",
  "skills_gap",
  "experience_level",
  "position_filled",
  "compensation",
  "location",
  "culture_fit",
  "other",
  "unknown",
] as const;

export type InterviewKind = (typeof INTERVIEW_KINDS)[number];
export type InterviewOutcome = (typeof INTERVIEW_OUTCOMES)[number];
export type RejectionStage = (typeof REJECTION_STAGES)[number];
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export const InterviewInputSchema = z.object({
  round: z.string().trim().min(1).max(100),
  kind: z.enum(INTERVIEW_KINDS).default("video"),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.coerce.number().int().min(5).max(600).default(60),
  location: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(5000).optional(),
});

export const RejectionInputSchema = z.object({
  stage: z.enum(REJECTION_STAGES),
  reason: z.enum(REJECTION_REASONS),
  note: z.string().trim().max(1000).optional(),
});

export const WeeklyGoalInputSchema = z.object({
  applications: z.coerce.number().int().min(0).max(200),
  followUps: z.coerce.number().int().min(0).max(200),
  interviewsPrepped: z.coerce.number().int().min(0).max(50),
});

// ---------------------------------------------------------------------------
// Follow-ups and ghosting
// ---------------------------------------------------------------------------

export interface TrackedEvent {
  kind: "status_change" | "follow_up" | "response" | "note";
  occurredAt: string;
}

export interface FollowUpInput {
  status: ApplicationStatus;
  appliedAt: string | null;
  events: readonly TrackedEvent[];
  /** Start times of this application's interviews. */
  interviewTimes?: readonly string[];
}

export interface FollowUpState {
  /** Last time the employer showed signs of life (applied, status change, reply, interview). */
  lastActivityAt: string | null;
  daysQuiet: number;
  followUps: number;
  followUpDue: boolean;
  /** When the next follow-up is (or was) due; null when none is planned. */
  followUpDueAt: string | null;
  ghosted: boolean;
}

const ACTIVE = new Set<ApplicationStatus>(["applied", "interview"]);
const ms = (iso: string) => new Date(iso).getTime();
const maxIso = (xs: (string | null | undefined)[]) => {
  let best: string | null = null;
  for (const x of xs) if (x && (!best || ms(x) > ms(best))) best = x;
  return best;
};

/**
 * Derive follow-up and ghosted state. "Ghosted" is automatic: no reply, status change or
 * interview for GHOSTED_AFTER_DAYS while the application is still open.
 */
export function followUpState(app: FollowUpInput, now: Date = new Date()): FollowUpState {
  const t = now.getTime();
  const pastInterviews = (app.interviewTimes ?? []).filter((s) => ms(s) <= t);
  const lastActivityAt = maxIso([
    app.appliedAt,
    ...app.events.filter((e) => e.kind === "status_change" || e.kind === "response").map((e) => e.occurredAt),
    ...pastInterviews,
  ]);
  const followUpTimes = app.events.filter((e) => e.kind === "follow_up").map((e) => e.occurredAt);
  const followUpsSinceActivity = lastActivityAt ? followUpTimes.filter((f) => ms(f) >= ms(lastActivityAt)) : followUpTimes;
  const daysQuiet = lastActivityAt ? Math.floor((t - ms(lastActivityAt)) / DAY) : 0;
  const upcomingInterview = (app.interviewTimes ?? []).some((s) => ms(s) > t);

  const open = ACTIVE.has(app.status) && lastActivityAt != null && !upcomingInterview;
  const ghosted = open && daysQuiet >= GHOSTED_AFTER_DAYS;

  let followUpDueAt: string | null = null;
  if (open && !ghosted && followUpsSinceActivity.length < MAX_FOLLOW_UPS) {
    const since = maxIso([lastActivityAt, ...followUpsSinceActivity])!;
    followUpDueAt = new Date(ms(since) + FOLLOW_UP_AFTER_DAYS * DAY).toISOString();
  }
  return {
    lastActivityAt,
    daysQuiet,
    followUps: followUpsSinceActivity.length,
    followUpDue: followUpDueAt != null && ms(followUpDueAt) <= t,
    followUpDueAt,
    ghosted,
  };
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

const ROLE_FAMILIES: [string, RegExp][] = [
  ["Engineering manager", /\b(engineering manager|head of engineering|vp engineering|director of engineering|cto)\b/],
  ["Machine learning / AI", /\b(machine learning|ml|ai|deep learning|nlp|computer vision|llm)\b/],
  ["Data", /\b(data|analytics|analyst|bi|business intelligence)\b/],
  ["DevOps / SRE / Cloud", /\b(devops|sre|site reliability|platform|cloud|infrastructure)\b/],
  ["Mobile", /\b(android|ios|mobile|flutter|react native)\b/],
  ["QA / Test", /\b(qa|quality|test|sdet)\b/],
  ["Security", /\b(security|appsec|infosec)\b/],
  ["Full-stack", /\b(full[ -]?stack)\b/],
  ["Frontend", /\b(front[ -]?end|ui engineer|react|angular|vue)\b/],
  ["Backend", /\b(back[ -]?end|api|java|golang|go|python|node)\b/],
  ["Product", /\b(product manager|product owner|pm)\b/],
  ["Design", /\b(designer|ux|ui\/ux|product design)\b/],
  ["Software engineering", /\b(software|engineer|developer|sde|programmer)\b/],
];

/** Bucket a job title into a role family for analytics. */
export function roleFamily(title: string): string {
  const t = title.toLowerCase();
  for (const [family, re] of ROLE_FAMILIES) if (re.test(t)) return family;
  return "Other";
}

/** Label for which resume an application went out with. */
export function resumeVersionLabel(resume: { kind: "base" | "tailored"; atsScore: number | null } | null): string {
  if (!resume) return "No resume";
  if (resume.kind === "base") return "Base resume";
  if (resume.atsScore == null) return "Tailored";
  if (resume.atsScore >= 80) return "Tailored · ATS 80+";
  if (resume.atsScore >= 60) return "Tailored · ATS 60–79";
  return "Tailored · ATS under 60";
}

export interface AnalyticsRecord {
  status: ApplicationStatus;
  /** Statuses this application has ever been in (from its history), current included. */
  reached: readonly ApplicationStatus[];
  source: string;
  resumeVersion: string;
  role: string;
  ghosted: boolean;
  rejectionReason?: RejectionReason | null;
}

export interface FunnelRow {
  key: string;
  applied: number;
  responded: number;
  interviews: number;
  offers: number;
  responseRate: number;
  interviewRate: number;
}

const SUBMITTED = new Set<ApplicationStatus>(["applied", "interview", "offer", "rejected"]);

function summarize(key: string, rows: readonly AnalyticsRecord[]): FunnelRow {
  const submitted = rows.filter((r) => r.reached.some((s) => SUBMITTED.has(s)));
  const interviews = submitted.filter((r) => r.reached.includes("interview") || r.reached.includes("offer")).length;
  const offers = submitted.filter((r) => r.reached.includes("offer")).length;
  // A rejection is still a response, unless it was logged as "no response".
  const responded = submitted.filter(
    (r) =>
      r.reached.includes("interview") ||
      r.reached.includes("offer") ||
      (r.status === "rejected" && r.rejectionReason !== "no_response"),
  ).length;
  const n = submitted.length;
  const pct = (x: number) => (n ? Math.round((x / n) * 100) : 0);
  return { key, applied: n, responded, interviews, offers, responseRate: pct(responded), interviewRate: pct(interviews) };
}

export type AnalyticsDimension = "source" | "resumeVersion" | "role";

/** Response and interview rates, overall and broken down by a dimension (largest groups first). */
export function funnelBy(records: readonly AnalyticsRecord[], dim: AnalyticsDimension): FunnelRow[] {
  const groups = new Map<string, AnalyticsRecord[]>();
  for (const r of records) groups.set(r[dim], [...(groups.get(r[dim]) ?? []), r]);
  return [...groups.entries()]
    .map(([k, rows]) => summarize(k, rows))
    .filter((r) => r.applied > 0)
    .sort((a, b) => b.applied - a.applied || a.key.localeCompare(b.key));
}

export function funnelTotal(records: readonly AnalyticsRecord[]): FunnelRow {
  return summarize("All", records);
}

// ---------------------------------------------------------------------------
// Rejection insights
// ---------------------------------------------------------------------------

export const STAGE_LABEL: Record<RejectionStage, string> = {
  application: "Application / resume screen",
  recruiter_screen: "Recruiter screen",
  technical: "Technical round",
  onsite: "Onsite / panel",
  final: "Final round",
  offer: "Offer stage",
};

export const REASON_LABEL: Record<RejectionReason, string> = {
  no_response: "No response (ghosted)",
  skills_gap: "Skills gap",
  experience_level: "Experience level",
  position_filled: "Position filled",
  compensation: "Compensation",
  location: "Location / remote",
  culture_fit: "Culture fit",
  other: "Other",
  unknown: "Not told",
};

export interface RejectionRecord {
  stage: RejectionStage;
  reason: RejectionReason;
  role: string;
  source: string;
}

export interface Count {
  key: string;
  count: number;
}

const tally = (xs: string[]): Count[] =>
  [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

export interface RejectionInsights {
  total: number;
  byStage: Count[];
  byReason: Count[];
  tips: string[];
}

/** Count rejections by stage and reason and turn clear patterns into plain-language tips. */
export function rejectionInsights(rows: readonly RejectionRecord[]): RejectionInsights {
  const byStage = tally(rows.map((r) => r.stage));
  const byReason = tally(rows.map((r) => r.reason));
  const total = rows.length;
  const tips: string[] = [];
  if (total >= 3) {
    const share = (n: number) => n / total;
    const stage = (k: RejectionStage) => byStage.find((c) => c.key === k)?.count ?? 0;
    const reason = (k: RejectionReason) => byReason.find((c) => c.key === k)?.count ?? 0;

    if (share(stage("application")) >= 0.5)
      tips.push(
        "Most rejections happen before anyone talks to you. Focus on the resume: raise ATS match, mirror the JD's must-have skills, and ask for referrals.",
      );
    if (share(stage("recruiter_screen")) >= 0.3)
      tips.push("You're getting screened out by recruiters. Tighten your pitch, and check that salary and notice-period expectations line up early.");
    if (share(stage("technical")) >= 0.3)
      tips.push("Technical rounds are the main drop-off. Plan focused practice on the topics these roles test.");
    if (share(stage("onsite") + stage("final")) >= 0.3)
      tips.push("You're reaching late rounds but not converting. Prepare behavioural stories and questions for the hiring manager.");
    if (share(reason("skills_gap")) >= 0.3) tips.push("Skills gaps come up often. Compare the missing skills across these jobs and pick one to close.");
    if (share(reason("experience_level")) >= 0.3)
      tips.push("Experience level is a frequent reason. Try roles one level closer to your current title.");
    if (share(reason("compensation")) >= 0.3) tips.push("Compensation is a common blocker. Recheck your expected CTC against these roles' ranges.");
    if (share(reason("no_response")) >= 0.4)
      tips.push("Many applications go unanswered. Follow up after a week and favour channels with better response rates in the analytics above.");

    const roles = tally(rows.map((r) => r.role));
    if (roles[0] && roles.length > 1 && share(roles[0].count) >= 0.6)
      tips.push(`Most rejections are for ${roles[0].key} roles. See whether another role family is getting better responses.`);
  }
  return { total, byStage, byReason, tips };
}

// ---------------------------------------------------------------------------
// Weekly goals
// ---------------------------------------------------------------------------

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/** Calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function localDate(d: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Monday (YYYY-MM-DD) of the week containing `d` in the time zone. */
export function weekStart(d: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const day = new Date(`${localDate(d, timeZone)}T00:00:00Z`);
  const isoDow = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() - (isoDow - 1));
  return day.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whether an instant falls in the week starting `monday` (in the time zone). */
export function inWeek(iso: string, monday: string, timeZone: string = DEFAULT_TIME_ZONE): boolean {
  return weekStart(new Date(iso), timeZone) === monday;
}

// ---------------------------------------------------------------------------
// iCalendar export
// ---------------------------------------------------------------------------

export interface IcsInterview {
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  location?: string | null;
  description?: string | null;
  url?: string | null;
  cancelled?: boolean;
}

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fold lines longer than 75 octets, as RFC 5545 requires. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * Build an .ics calendar. Each interview gets two reminders: a prep reminder the day before
 * and a heads-up one hour before.
 */
export function buildIcs(interviews: readonly IcsInterview[], now: Date = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//JobPilot//Interviews//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const iv of interviews) {
    const start = new Date(iv.startsAt);
    const end = new Date(start.getTime() + iv.durationMinutes * 60_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${iv.id}@jobpilot`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsText(iv.title)}`,
    );
    if (iv.location) lines.push(`LOCATION:${icsText(iv.location)}`);
    if (iv.description) lines.push(`DESCRIPTION:${icsText(iv.description)}`);
    if (iv.url) lines.push(`URL:${iv.url}`);
    if (iv.cancelled) lines.push("STATUS:CANCELLED");
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsText(`Prep for tomorrow: ${iv.title}`)}`,
      "TRIGGER:-P1D",
      "END:VALARM",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsText(`In 1 hour: ${iv.title}`)}`,
      "TRIGGER:-PT1H",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
