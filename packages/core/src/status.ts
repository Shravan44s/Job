import type { ApplicationStatus } from "./schemas";

/**
 * Allowed application status transitions.
 * Key safety rule: nothing reaches "submitting"/"applied" without passing through "approved".
 */
const TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  discovered: ["tailored", "queued", "withdrawn"],
  tailored: ["queued", "withdrawn"],
  queued: ["approved", "tailored", "withdrawn"],
  approved: ["submitting", "queued", "withdrawn"],
  submitting: ["applied", "approved"], // back to approved if the submit fails
  applied: ["interview", "offer", "rejected", "withdrawn"],
  interview: ["offer", "rejected", "withdrawn"],
  offer: ["withdrawn"],
  rejected: [],
  withdrawn: [],
};

export function canTransition(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: ApplicationStatus, to: ApplicationStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid application status transition: ${from} -> ${to}`);
  }
}

export function nextStatuses(from: ApplicationStatus): readonly ApplicationStatus[] {
  return TRANSITIONS[from];
}
