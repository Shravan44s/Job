"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  detectApplyMethod,
  detectSource,
  JobSchema,
  normalizePosting,
  ParsedJDSchema,
  parsePostingUrl,
  postingApiUrl,
  type ImportedJob,
} from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { getProfile, ingestJob, upsertTailoredResume } from "@/lib/pipeline";

export type AddJobState = { error?: string; fieldErrors?: Record<string, string> };

const optional = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? undefined : s;
};

/** "18,00,000" / "1800000" → 1800000; blank → undefined; junk → NaN (fails validation). */
const amount = (v: FormDataEntryValue | null) => {
  const s = optional(v)?.replace(/[,\s_]/g, "");
  return s === undefined ? undefined : /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s)) : Number.NaN;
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
    externalId: optional(form.get("externalId")),
    postedAt: optional(form.get("postedAt")),
    salaryMin: amount(form.get("salaryMin")),
    salaryMax: amount(form.get("salaryMax")),
    salaryCurrency: optional(form.get("salaryCurrency"))?.toUpperCase(),
    salaryPeriod: optional(form.get("salaryPeriod")),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= key.startsWith("salary") && issue.code === "invalid_type" ? "Enter a number" : key === "description" ? "Paste the full job description (at least 30 characters)." : issue.message;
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
    supabase.from("jobs").select("id, parsed, description").eq("id", id).single(),
    getProfile(supabase),
  ]);
  if (!job || !profile) throw new Error("Job or profile not found");

  const resumeId = await upsertTailoredResume(
    supabase,
    user.id,
    id,
    profile,
    ParsedJDSchema.parse(job.parsed),
    job.description as string,
  );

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

export type ImportResult = { job?: ImportedJob; error?: string };

/**
 * Fetch a Greenhouse, Lever or Ashby posting through the board's public API to prefill the
 * add-job form. Only those fixed API hosts are ever requested.
 */
export async function importJobFromLink(link: string): Promise<ImportResult> {
  await requireUser();
  const ref = typeof link === "string" && link.length <= 2000 ? parsePostingUrl(link) : null;
  if (!ref) {
    return { error: "Paste a Greenhouse, Lever or Ashby job link. For other sites, paste the description below." };
  }
  try {
    const res = await fetch(postingApiUrl(ref), {
      headers: { accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return { error: "That posting wasn't found. It may have been closed." };
    if (!res.ok) return { error: `The job board answered with an error (${res.status}). Try again or paste the description.` };
    const text = await res.text();
    if (text.length > 5_000_000) return { error: "That job board's response was too large to import." };
    const job = normalizePosting(ref, JSON.parse(text));
    if (!job) return { error: "That posting wasn't found. It may have been closed." };
    return { job: { ...job, description: job.description.slice(0, 50_000) } };
  } catch (e) {
    console.error(e);
    return { error: "Couldn't reach the job board. Try again or paste the description." };
  }
}

/** Triage: hide a saved job from the "Should I apply?" list (reversible). */
export async function setSkipped(jobId: string, skipped: boolean): Promise<void> {
  const id = Id.parse(jobId);
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("jobs")
    .update({ skipped_at: skipped ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/jobs/triage");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${id}`);
}
