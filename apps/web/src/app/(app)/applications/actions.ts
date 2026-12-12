"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ApplicationStatusSchema, canTransition, RejectionInputSchema } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";

// Statuses a user can set by hand from the pipeline board.
// Rejections go through rejectApplication so the stage and reason are recorded.
const MANUAL = ["interview", "offer", "withdrawn"] as const;

export async function moveApplication(applicationId: string, form: FormData): Promise<void> {
  const id = z.uuid().parse(applicationId);
  const to = ApplicationStatusSchema.extract(MANUAL).parse(form.get("to"));
  const { supabase, user } = await requireUser();

  const { data: app } = await supabase.from("applications").select("status").eq("id", id).single();
  if (!app || !canTransition(app.status, to)) throw new Error("That move isn't allowed");

  const { error } = await supabase.from("applications").update({ status: to }).eq("id", id).eq("status", app.status);
  if (error) throw new Error(error.message);
  await audit(user.id, "application.status_changed", { type: "application", id }, { from: app.status, to });
  revalidateTracking();
}

const LOGGABLE = z.enum(["follow_up", "response"]);

/** Log a follow-up the user sent, or a reply they received (which resets the ghosted clock). */
export async function logApplicationEvent(applicationId: string, kind: string): Promise<void> {
  const id = z.uuid().parse(applicationId);
  const k = LOGGABLE.parse(kind);
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("application_events").insert({ user_id: user.id, application_id: id, kind: k });
  if (error) throw new Error(error.message);
  revalidateTracking();
}

/** Mark an application rejected and record at which stage and why, for rejection insights. */
export async function rejectApplication(applicationId: string, form: FormData): Promise<void> {
  const id = z.uuid().parse(applicationId);
  const input = RejectionInputSchema.parse({
    stage: form.get("stage"),
    reason: form.get("reason"),
    note: (form.get("note") as string | null)?.trim() || undefined,
  });
  const { supabase, user } = await requireUser();

  const { data: app } = await supabase.from("applications").select("status").eq("id", id).single();
  if (!app || !canTransition(app.status, "rejected")) throw new Error("That move isn't allowed");

  const { error } = await supabase.from("applications").update({ status: "rejected" }).eq("id", id).eq("status", app.status);
  if (error) throw new Error(error.message);
  const { error: rejErr } = await supabase
    .from("rejections")
    .upsert({ user_id: user.id, application_id: id, ...input }, { onConflict: "application_id" });
  if (rejErr) throw new Error(rejErr.message);
  await audit(user.id, "application.status_changed", { type: "application", id }, { from: app.status, to: "rejected", reason: input.reason });
  revalidateTracking();
}

function revalidateTracking() {
  for (const p of ["/applications", "/dashboard", "/insights", "/interviews"]) revalidatePath(p);
}
