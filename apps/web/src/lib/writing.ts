import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@jobpilot/core";
import type { GroundingResult, JobFacts } from "@jobpilot/writer";
import { getProfile } from "@/lib/pipeline";
import { writerModel } from "@/lib/ai-writer";

export type DraftKind = "cover_letter" | "interview_prep" | "linkedin";

export async function loadJob(supabase: SupabaseClient, jobId: string) {
  const { data } = await supabase
    .from("jobs")
    .select("id, company, title, location, description, apply_url")
    .eq("id", jobId)
    .maybeSingle<JobFacts & { id: string; apply_url: string | null }>();
  return data;
}

/** Profile and job for a writing action; null-safe messages for the UI. */
export async function loadContext(
  supabase: SupabaseClient,
  jobId: string,
): Promise<{ profile: Profile; job: JobFacts & { id: string } } | { error: string }> {
  const [profile, job] = await Promise.all([getProfile(supabase), loadJob(supabase, jobId)]);
  if (!job) return { error: "Job not found." };
  if (!profile || profile.experience.length + profile.projects.length === 0)
    return { error: "Add your experience to your profile first. The writer only uses facts from it." };
  return { profile, job };
}

export async function loadDraft<T>(supabase: SupabaseClient, kind: DraftKind, jobId: string | null) {
  let q = supabase.from("writing_drafts").select("content, grounding, updated_at").eq("kind", kind);
  q = jobId ? q.eq("job_id", jobId) : q.is("job_id", null);
  const { data } = await q.maybeSingle<{ content: T; grounding: GroundingResult | null; updated_at: string }>();
  return data;
}

export async function saveDraft(
  supabase: SupabaseClient,
  userId: string,
  kind: DraftKind,
  jobId: string | null,
  content: unknown,
  grounding: GroundingResult | null,
  model: string | null = writerModel(),
): Promise<void> {
  const { error } = await supabase
    .from("writing_drafts")
    .upsert({ user_id: userId, kind, job_id: jobId, content, grounding, model }, { onConflict: "user_id,kind,job_id" });
  if (error) throw new Error(`Failed to save draft: ${error.message}`);
}
