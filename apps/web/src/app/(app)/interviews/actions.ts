"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INTERVIEW_OUTCOMES, InterviewInputSchema, canTransition } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";

export type ScheduleState = { error?: string; ok?: boolean };

const text = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);

function revalidate() {
  for (const p of ["/interviews", "/applications", "/dashboard", "/insights"]) revalidatePath(p);
}

/** Schedule an interview. An application still in "applied" moves to "interview". */
export async function scheduleInterview(_prev: ScheduleState, form: FormData): Promise<ScheduleState> {
  const appId = z.uuid().safeParse(form.get("applicationId"));
  if (!appId.success) return { error: "Pick the application this interview is for." };
  const parsed = InterviewInputSchema.safeParse({
    round: text(form.get("round")),
    kind: text(form.get("kind")),
    startsAt: text(form.get("startsAt")),
    durationMinutes: text(form.get("durationMinutes")),
    location: text(form.get("location")),
    notes: text(form.get("notes")),
  });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return { error: field === "startsAt" ? "Pick a date and time." : field === "round" ? "Name the round, e.g. \"Technical 1\"." : "Check the form and try again." };
  }

  const { supabase, user } = await requireUser();
  const { data: app } = await supabase.from("applications").select("status").eq("id", appId.data).single();
  if (!app) return { error: "Application not found." };

  const i = parsed.data;
  const { error } = await supabase.from("interviews").insert({
    user_id: user.id,
    application_id: appId.data,
    round: i.round,
    kind: i.kind,
    starts_at: i.startsAt,
    duration_minutes: i.durationMinutes,
    location: i.location,
    notes: i.notes,
  });
  if (error) return { error: "Couldn't save the interview. Please try again." };
  if (app.status === "applied" && canTransition("applied", "interview")) {
    await supabase.from("applications").update({ status: "interview" }).eq("id", appId.data).eq("status", "applied");
  }
  revalidate();
  return { ok: true };
}

export async function setPrepDone(interviewId: string, done: boolean): Promise<void> {
  const id = z.uuid().parse(interviewId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("interviews").update({ prep_done: done }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidate();
}

export async function setOutcome(interviewId: string, outcome: string): Promise<void> {
  const id = z.uuid().parse(interviewId);
  const o = z.enum(INTERVIEW_OUTCOMES).parse(outcome);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("interviews").update({ outcome: o }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidate();
}

export async function deleteInterview(interviewId: string): Promise<void> {
  const id = z.uuid().parse(interviewId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("interviews").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidate();
}
