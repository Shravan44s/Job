import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, inWeek, weekStart } from "@jobpilot/core";
import { TIME_ZONE, type TrackedApplication } from "@/lib/tracking";

export interface GoalProgress {
  key: "applications" | "followUps" | "interviewsPrepped";
  label: string;
  done: number;
  target: number;
}

export interface WeekProgress {
  weekStart: string;
  weekEnd: string;
  hasGoal: boolean;
  items: GoalProgress[];
  /** Applications sent in each of the last 6 weeks, oldest first. */
  history: { weekStart: string; applications: number; target: number | null }[];
}

/** This week's goals and what's been done towards them, from already-loaded applications. */
export async function loadWeekProgress(supabase: SupabaseClient, apps: TrackedApplication[], now = new Date()): Promise<WeekProgress> {
  const monday = weekStart(now, TIME_ZONE);
  const firstWeek = addDays(monday, -35);
  const { data } = await supabase
    .from("weekly_goals")
    .select("week_start, applications, follow_ups, interviews_prepped")
    .gte("week_start", firstWeek)
    .overrideTypes<{ week_start: string; applications: number; follow_ups: number; interviews_prepped: number }[], { merge: false }>();
  const goals = new Map((data ?? []).map((g) => [g.week_start, g]));
  const goal = goals.get(monday);

  const appliedIn = (w: string) => apps.filter((a) => a.appliedAt && inWeek(a.appliedAt, w, TIME_ZONE)).length;
  const followUps = apps.flatMap((a) => a.events).filter((e) => e.kind === "follow_up" && inWeek(e.occurredAt, monday, TIME_ZONE)).length;
  const prepped = apps.flatMap((a) => a.interviews).filter((i) => i.prepDone && inWeek(i.startsAt, monday, TIME_ZONE)).length;

  return {
    weekStart: monday,
    weekEnd: addDays(monday, 6),
    hasGoal: Boolean(goal),
    items: [
      { key: "applications", label: "Applications sent", done: appliedIn(monday), target: goal?.applications ?? 0 },
      { key: "followUps", label: "Follow-ups sent", done: followUps, target: goal?.follow_ups ?? 0 },
      { key: "interviewsPrepped", label: "Interviews prepped", done: prepped, target: goal?.interviews_prepped ?? 0 },
    ],
    history: [5, 4, 3, 2, 1, 0].map((n) => {
      const w = addDays(monday, -7 * n);
      return { weekStart: w, applications: appliedIn(w), target: goals.get(w)?.applications ?? null };
    }),
  };
}
