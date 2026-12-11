"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { detectApplyMethod, detectSource, JobSchema, ParsedJDSchema } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { getProfile, ingestJob, upsertTailoredResume } from "@/lib/pipeline";

export type AddJobState = { error?: string; fieldErrors?: Record<string, string> };

const optional = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? undefined : s;
};

export async function addJob(_prev: AddJobState, form: FormData): Promise<AddJobState> {
  const { supabase, user } = await requireUser();
  const applyUrl = optional(form.get("applyUrl"));
  const applyEmail = optional(form.get("applyEmail"));

  const parsed = JobSchema.safeParse({
    source: detectSource(applyUrl),
    company: optional(form.get("company")),
    title: optional(form.get("title")),
    location: optional(form.get("location")),
    description: optional(form.get("description")),
    applyUrl,
    applyEmail,
    applyMethod: detectApplyMethod({ applyUrl, applyEmail }),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= key === "description" ? "Paste the full job description (at least 30 characters)." : issue.message;
    }
    return { fieldErrors };
  }

  let jobId: string;
  try {
    ({ jobId } = await ingestJob(supabase, user.id, parsed.data));
  } catch (e) {
    console.error(e);
    return { error: "Couldn't save this job. Please try again." };
  }
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
  redirect(`/jobs/${jobId}`);
}

const Id = z.uuid();

export async function retailor(jobId: string): Promise<void> {
  const id = Id.parse(jobId);
  const { supabase, user } = await requireUser();
  const [{ data: job }, profile] = await Promise.all([
    supabase.from("jobs").select("id, parsed").eq("id", id).single(),
    getProfile(supabase),
  ]);
  if (!job || !profile) throw new Error("Job or profile not found");

  const resumeId = await upsertTailoredResume(supabase, user.id, id, profile, ParsedJDSchema.parse(job.parsed));

  const { data: app } = await supabase.from("applications").select("id, status").eq("job_id", id).single();
  if (app) {
    await supabase
      .from("applications")
      .update({ resume_id: resumeId, ...(app.status === "discovered" ? { status: "tailored" } : {}) })
      .eq("id", app.id);
  }
  revalidatePath(`/jobs/${id}`);
}

export async function queueForReview(jobId: string): Promise<void> {
  const id = Id.parse(jobId);
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("applications")
    .update({ status: "queued" })
    .eq("job_id", id)
    .in("status", ["discovered", "tailored"]);
  if (error) throw new Error(error.message);
  revalidatePath(`/jobs/${id}`);
  revalidatePath("/review");
  revalidatePath("/", "layout");
}

export async function deleteJob(jobId: string): Promise<void> {
  const id = Id.parse(jobId);
  const { supabase } = await requireUser();
  await supabase.from("jobs").delete().eq("id", id);
  revalidatePath("/jobs");
  redirect("/jobs");
}
