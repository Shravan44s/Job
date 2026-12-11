"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ApplicationStatusSchema, canTransition } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";

// Statuses a user can set by hand from the pipeline board.
const MANUAL = ["interview", "offer", "rejected", "withdrawn"] as const;

export async function moveApplication(applicationId: string, form: FormData): Promise<void> {
  const id = z.uuid().parse(applicationId);
  const to = ApplicationStatusSchema.extract(MANUAL).parse(form.get("to"));
  const { supabase, user } = await requireUser();

  const { data: app } = await supabase.from("applications").select("status").eq("id", id).single();
  if (!app || !canTransition(app.status, to)) throw new Error("That move isn't allowed");

  const { error } = await supabase.from("applications").update({ status: to }).eq("id", id).eq("status", app.status);
  if (error) throw new Error(error.message);
  await audit(user.id, "application.status_changed", { type: "application", id }, { from: app.status, to });
  revalidatePath("/applications");
  revalidatePath("/dashboard");
}
