import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TIME_ZONE,
  followUpState,
  resumeVersionLabel,
  roleFamily,
  type AnalyticsRecord,
  type ApplicationStatus,
  type FollowUpState,
  type InterviewKind,
  type InterviewOutcome,
  type JobSource,
  type RejectionReason,
  type RejectionStage,
  type TrackedEvent,
} from "@jobpilot/core";
import { first, SOURCE_LABEL } from "@/lib/format";

/** Time zone used to show interview times and to decide which week a goal belongs to. */
export const TIME_ZONE = process.env.APP_TIME_ZONE || DEFAULT_TIME_ZONE;

export const TRACKED_STATUSES: ApplicationStatus[] = ["applied", "interview", "offer", "rejected", "withdrawn"];

type Row = {
  id: string;
  status: ApplicationStatus;
  applied_at: string | null;
  jobs: { id: string; company: string; title: string; source: JobSource } | null;
  resumes: { kind: "base" | "tailored"; ats_score: number | null } | { kind: "base" | "tailored"; ats_score: number | null }[] | null;
  application_events: { kind: TrackedEvent["kind"]; to_status: ApplicationStatus | null; occurred_at: string }[];
  interviews: { id: string; starts_at: string; prep_done: boolean; outcome: InterviewOutcome }[];
  rejections: { stage: RejectionStage; reason: RejectionReason } | { stage: RejectionStage; reason: RejectionReason }[] | null;
};

export interface TrackedApplication {
  id: string;
  status: ApplicationStatus;
  appliedAt: string | null;
  job: { id: string; company: string; title: string; source: JobSource };
  resume: { kind: "base" | "tailored"; atsScore: number | null } | null;
  events: { kind: TrackedEvent["kind"]; toStatus: ApplicationStatus | null; occurredAt: string }[];
  interviews: { id: string; startsAt: string; prepDone: boolean; outcome: InterviewOutcome }[];
  rejection: { stage: RejectionStage; reason: RejectionReason } | null;
  tracking: FollowUpState;
}

/** Every submitted application with its history, interviews and rejection, plus derived follow-up state. */
export async function loadTrackedApplications(supabase: SupabaseClient, now = new Date()): Promise<TrackedApplication[]> {
  const { data, error } = await supabase
    .from("applications")
    .select(
      "id, status, applied_at, jobs(id, company, title, source), resumes(kind, ats_score), application_events(kind, to_status, occurred_at), interviews(id, starts_at, prep_done, outcome), rejections(stage, reason)",
    )
    .in("status", TRACKED_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(1000)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(`Failed to load applications: ${error.message}`);

  return (data ?? [])
    .filter((r) => r.jobs)
    .map((r) => {
      const events = r.application_events.map((e) => ({ kind: e.kind, toStatus: e.to_status, occurredAt: e.occurred_at }));
      const interviews = r.interviews
        .map((i) => ({ id: i.id, startsAt: i.starts_at, prepDone: i.prep_done, outcome: i.outcome }))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const resume = first(r.resumes);
      return {
        id: r.id,
        status: r.status,
        appliedAt: r.applied_at,
        job: r.jobs!,
        resume: resume ? { kind: resume.kind, atsScore: resume.ats_score } : null,
        events,
        interviews,
        rejection: first(r.rejections) ?? null,
        tracking: followUpState(
          {
            status: r.status,
            appliedAt: r.applied_at,
            events,
            interviewTimes: interviews.filter((i) => i.outcome !== "cancelled").map((i) => i.startsAt),
          },
          now,
        ),
      };
    });
}

/** Shape tracked applications for the funnel analytics in @jobpilot/core. */
export function toAnalyticsRecords(apps: TrackedApplication[]): AnalyticsRecord[] {
  return apps.map((a) => {
    const reached = new Set<ApplicationStatus>([a.status, ...a.events.flatMap((e) => (e.toStatus ? [e.toStatus] : []))]);
    if (a.interviews.some((i) => i.outcome !== "cancelled")) reached.add("interview");
    if (a.appliedAt) reached.add("applied");
    return {
      status: a.status,
      reached: [...reached],
      source: SOURCE_LABEL[a.job.source],
      resumeVersion: resumeVersionLabel(a.resume),
      role: roleFamily(a.job.title),
      ghosted: a.tracking.ghosted,
      rejectionReason: a.rejection?.reason ?? null,
    };
  });
}

export function formatDateTime(iso: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...opts,
  }).format(new Date(iso));
}

export const INTERVIEW_KIND_LABEL: Record<InterviewKind, string> = {
  phone: "Phone",
  video: "Video call",
  onsite: "Onsite",
  technical: "Technical",
  hr: "HR",
  other: "Other",
};

/** Request time for server components (they render once per request, so this is stable). */
export function requestTime(): number {
  return Date.now();
}
