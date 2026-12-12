import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ProfileSchema, type Job, type ParsedJD, type Profile, type ResumeContent } from "@jobpilot/core";
import {
  aiTailor,
  heuristicTailor,
  parseJobDescription,
  profileToResume,
  scoreResume,
  validateTailoring,
  type AtsResult,
  type ValidationIssue,
  type ValidationResult,
} from "@jobpilot/ats";
import { claudeCompleter, claudeModel, isClaudeConfigured } from "@/lib/ai";

export function dedupeKey(job: Pick<Job, "company" | "title" | "location">): string {
  const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return createHash("sha256").update(`${norm(job.company)}|${norm(job.title)}|${norm(job.location)}`).digest("hex");
}

export async function getProfile(supabase: SupabaseClient): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("data").maybeSingle();
  if (error) throw new Error(`Failed to load profile: ${error.message}`);
  if (!data) return null;
  const parsed = ProfileSchema.safeParse(data.data);
  return parsed.success ? parsed.data : null;
}

export type TailorEngine = "heuristic" | "claude";

/** What happened on the Claude path, stored as resumes.ai_report. */
export interface AiReport {
  model: string;
  attempts: number;
  /** "ok": Claude's resume is used. "rejected": guardrail failed every attempt. "error": the call failed. */
  outcome: "ok" | "rejected" | "error";
  issues: ValidationIssue[];
  error?: string;
}

export interface TailorOutput {
  content: ResumeContent;
  ats: AtsResult;
  baseScore: number;
  validation: ValidationResult;
  engine: TailorEngine;
  aiReport: AiReport | null;
}

/** Deterministic tailoring; falls back to the untailored profile if validation ever fails. */
function heuristicOutput(profile: Profile, jd: ParsedJD, baseScore: number): Omit<TailorOutput, "aiReport"> {
  const content = heuristicTailor(profile, jd);
  const validation = validateTailoring(profile, content);
  if (!validation.ok) {
    // Never ship a resume with unverified claims; fall back to the untailored profile.
    const safe = profileToResume(profile);
    return { content: safe, ats: scoreResume(safe, jd), baseScore, validation, engine: "heuristic" };
  }
  return { content, ats: scoreResume(content, jd), baseScore, validation, engine: "heuristic" };
}

/**
 * Tailor a resume for a parsed JD. With ANTHROPIC_API_KEY set, Claude rewrites it first; its output
 * must pass validateTailoring (with one retry that gets the issues back). If Claude's rewrite is
 * rejected or the call fails, the deterministic tailor is used, so tailoring never blocks on the API.
 */
export async function tailorForJob(profile: Profile, jd: ParsedJD, jobDescription: string): Promise<TailorOutput> {
  const baseScore = scoreResume(profileToResume(profile), jd).score;
  if (!isClaudeConfigured()) return { ...heuristicOutput(profile, jd, baseScore), aiReport: null };

  const model = claudeModel();
  let aiReport: AiReport;
  try {
    const res = await aiTailor({ profile, jd, jobDescription, complete: claudeCompleter });
    if (res.content) {
      return {
        content: res.content,
        ats: scoreResume(res.content, jd),
        baseScore,
        validation: res.validation,
        engine: "claude",
        aiReport: { model, attempts: res.attempts, outcome: "ok", issues: [] },
      };
    }
    aiReport = { model, attempts: res.attempts, outcome: "rejected", issues: res.validation.issues.slice(0, 20) };
  } catch (e) {
    console.error("Claude tailoring failed", e);
    aiReport = { model, attempts: 0, outcome: "error", issues: [], error: "Claude could not be reached" };
  }
  return { ...heuristicOutput(profile, jd, baseScore), aiReport };
}

/**
 * Persist a job and, when a profile exists, a tailored resume + application row.
 * All writes go through the user's session, so RLS enforces ownership.
 */
export async function ingestJob(
  supabase: SupabaseClient,
  userId: string,
  job: Job,
): Promise<{ jobId: string; duplicate: boolean }> {
  const parsed = parseJobDescription(job.description);
  const key = dedupeKey(job);

  const { data: existing } = await supabase.from("jobs").select("id").eq("dedupe_key", key).maybeSingle();
  if (existing) return { jobId: existing.id as string, duplicate: true };

  const { data: inserted, error } = await supabase
    .from("jobs")
    .insert({
      user_id: userId,
      source: job.source,
      external_id: job.externalId,
      company: job.company,
      title: job.title,
      location: job.location,
      description: job.description,
      apply_url: job.applyUrl,
      apply_email: job.applyEmail,
      apply_method: job.applyMethod,
      posted_at: job.postedAt,
      salary_min: job.salaryMin,
      salary_max: job.salaryMax,
      salary_currency: job.salaryMin !== undefined || job.salaryMax !== undefined ? (job.salaryCurrency ?? "INR") : undefined,
      salary_period: job.salaryMin !== undefined || job.salaryMax !== undefined ? (job.salaryPeriod ?? "year") : undefined,
      parsed,
      dedupe_key: key,
    })
    .select("id")
    .single();
  if (error || !inserted) throw new Error(`Failed to save job: ${error?.message}`);
  const jobId = inserted.id as string;

  const profile = await getProfile(supabase);
  let resumeId: string | null = null;
  if (profile) {
    resumeId = await upsertTailoredResume(supabase, userId, jobId, profile, parsed, job.description);
  }

  const { error: appErr } = await supabase.from("applications").insert({
    user_id: userId,
    job_id: jobId,
    resume_id: resumeId,
    method: job.applyMethod,
    status: resumeId ? "tailored" : "discovered",
  });
  if (appErr) throw new Error(`Failed to create application: ${appErr.message}`);

  return { jobId, duplicate: false };
}

export async function upsertTailoredResume(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  profile: Profile,
  parsed: ParsedJD,
  jobDescription: string,
): Promise<string> {
  const out = await tailorForJob(profile, parsed, jobDescription);
  const { data, error } = await supabase
    .from("resumes")
    .upsert(
      {
        user_id: userId,
        kind: "tailored",
        job_id: jobId,
        content: out.content,
        ats_score: out.ats.score,
        ats_report: out.ats,
        base_score: out.baseScore,
        validation: out.validation,
        tailor_engine: out.engine,
        ai_report: out.aiReport,
      },
      { onConflict: "user_id,job_id" },
    )
    .select("id")
    .single();
  if (error || !data) throw new Error(`Failed to save tailored resume: ${error?.message}`);
  return data.id as string;
}
