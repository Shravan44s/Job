"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";

const Ids = z.array(z.uuid()).min(1).max(100);
const Id = z.uuid();

function refresh() {
  revalidatePath("/review");
  revalidatePath("/applications");
  revalidatePath("/dashboard");
  revalidatePath("/", "layout");
}

export type ApproveState = { error?: string; approved?: number };

/** Approve a batch of queued applications. Only rows the user owns and that are still queued change. */
export async function approveApplications(_prev: ApproveState, form: FormData): Promise<ApproveState> {
  const parsed = Ids.safeParse(form.getAll("ids"));
  if (!parsed.success) return { error: "Select at least one application." };
  const { supabase, user } = await requireUser();

  const { data: batch, error: batchErr } = await supabase
    .from("apply_batches")
    .insert({ user_id: user.id, approved_at: new Date().toISOString() })
    .select("id")
    .single();
  if (batchErr || !batch) return { error: "Couldn't create the batch. Try again." };

  const { data, error } = await supabase
    .from("applications")
    .update({ status: "approved", batch_id: batch.id })
    .in("id", parsed.data)
    .eq("status", "queued")
    .select("id");
  if (error) return { error: "Approval failed. Try again." };

  await audit(user.id, "applications.approved", { type: "apply_batch", id: batch.id }, { applicationIds: data?.map((d) => d.id) });
  refresh();
  return { approved: data?.length ?? 0 };
}

export async function removeFromQueue(applicationId: string): Promise<void> {
  const id = Id.parse(applicationId);
  const { supabase } = await requireUser();
  await supabase.from("applications").update({ status: "tailored" }).eq("id", id).eq("status", "queued");
  refresh();
}

/** User confirms they submitted the application (extension/external flow). */
export async function markApplied(applicationId: string): Promise<void> {
  const id = Id.parse(applicationId);
  const { supabase, user } = await requireUser();
  // approved -> submitting -> applied; the DB trigger rejects this unless it was approved.
  const step1 = await supabase.from("applications").update({ status: "submitting" }).eq("id", id).eq("status", "approved");
  if (step1.error) throw new Error(step1.error.message);
  const step2 = await supabase.from("applications").update({ status: "applied" }).eq("id", id).eq("status", "submitting");
  if (step2.error) throw new Error(step2.error.message);
  await audit(user.id, "application.marked_applied", { type: "application", id });
  refresh();
}

export async function unapprove(applicationId: string): Promise<void> {
  const id = Id.parse(applicationId);
  const { supabase } = await requireUser();
  await supabase.from("applications").update({ status: "queued" }).eq("id", id).eq("status", "approved");
  refresh();
}
