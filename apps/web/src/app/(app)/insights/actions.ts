"use server";
import { revalidatePath } from "next/cache";
import { weekStart, WeeklyGoalInputSchema } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { TIME_ZONE } from "@/lib/tracking";

/** Set this week's targets. */
export async function saveWeeklyGoal(form: FormData): Promise<void> {
  const input = WeeklyGoalInputSchema.parse({
    applications: form.get("applications") || 0,
    followUps: form.get("followUps") || 0,
    interviewsPrepped: form.get("interviewsPrepped") || 0,
  });
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("weekly_goals").upsert(
    {
      user_id: user.id,
      week_start: weekStart(new Date(), TIME_ZONE),
      applications: input.applications,
      follow_ups: input.followUps,
      interviews_prepped: input.interviewsPrepped,
    },
    { onConflict: "user_id,week_start" },
  );
  if (error) throw new Error(error.message);
  revalidatePath("/insights");
  revalidatePath("/dashboard");
}
