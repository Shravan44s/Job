import type { ApplicationStatus, JobSource } from "@jobpilot/core";

type Tone = "neutral" | "brand" | "success" | "warning" | "danger";

export const STATUS_META: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  discovered: { label: "Saved", tone: "neutral" },
  tailored: { label: "Tailored", tone: "brand" },
  queued: { label: "Awaiting review", tone: "warning" },
  approved: { label: "Approved", tone: "brand" },
  submitting: { label: "Submitting", tone: "brand" },
  applied: { label: "Applied", tone: "success" },
  interview: { label: "Interview", tone: "success" },
  offer: { label: "Offer", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const SOURCE_LABEL: Record<JobSource, string> = {
  manual: "Manual",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  workday: "Workday",
  linkedin: "LinkedIn",
  naukri: "Naukri",
  email: "Email",
  other: "Company site",
};

export function relativeDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const day = 86_400_000;
  if (diff < day) return "today";
  if (diff < 2 * day) return "yesterday";
  if (diff < 30 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Supabase returns to-one/to-many embeds as object or array depending on FK shape; normalize. */
export function first<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : (v ?? undefined);
}
