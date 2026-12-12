"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { draftScreeningAnswer, rewriteLinkedIn, type GroundingResult } from "@jobpilot/writer";
import { requireUser } from "@/lib/supabase/server";
import { claudeWriter, writerErrorMessage } from "@/lib/ai-writer";
import { getProfile } from "@/lib/pipeline";
import { loadJob, saveDraft } from "@/lib/writing";

const Id = z.uuid();
const opt = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

// ---------------------------------------------------------------------------
// Screening-answer bank
// ---------------------------------------------------------------------------

export type AnswerDraftState = {
  question?: string;
  answer?: string;
  needsInput?: string[];
  grounding?: GroundingResult;
  error?: string;
};

export async function draftAnswer(_prev: AnswerDraftState, form: FormData): Promise<AnswerDraftState> {
  const question = z.string().trim().min(3).max(1000).safeParse(form.get("question"));
  if (!question.success) return { error: "Type the question first." };
  const maxWords = z.coerce.number().int().min(10).max(500).catch(150).parse(form.get("maxWords"));
  const jobId = Id.safeParse(form.get("jobId"));

  const { supabase } = await requireUser();
  const [profile, job, { data: bank }] = await Promise.all([
    getProfile(supabase),
    jobId.success ? loadJob(supabase, jobId.data) : Promise.resolve(null),
    supabase.from("screening_answers").select("question, answer").order("updated_at", { ascending: false }).limit(15),
  ]);
  if (!profile) return { error: "Fill in your profile first. Answers only use facts from it." };
  try {
    const res = await draftScreeningAnswer(claudeWriter, {
      profile,
      question: question.data,
      job: job ?? undefined,
      bank: bank ?? [],
      maxWords,
    });
    return { question: question.data, ...res.output, grounding: res.grounding };
  } catch (e) {
    return { question: question.data, error: writerErrorMessage(e) };
  }
}

const AnswerSchema = z.object({
  question: z.string().trim().min(3).max(1000),
  answer: z.string().trim().min(1).max(5000),
  tags: z.array(z.string().trim().min(1).max(40)).max(10),
});

const tagsFrom = (v: FormDataEntryValue | null) =>
  [...new Set((typeof v === "string" ? v : "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];

export type SaveAnswerState = { error?: string; ok?: boolean };

export async function saveAnswer(_prev: SaveAnswerState, form: FormData): Promise<SaveAnswerState> {
  const parsed = AnswerSchema.safeParse({ question: form.get("question"), answer: form.get("answer"), tags: tagsFrom(form.get("tags")) });
  if (!parsed.success) return { error: "Add both a question and an answer." };
  const id = Id.safeParse(form.get("id"));
  const { supabase, user } = await requireUser();
  const { error } = id.success
    ? await supabase.from("screening_answers").update(parsed.data).eq("id", id.data)
    : await supabase.from("screening_answers").insert({ ...parsed.data, user_id: user.id });
  if (error) {
    console.error("saveAnswer", error.message);
    return { error: "Couldn't save. Try again." };
  }
  revalidatePath("/writing/answers");
  return { ok: true };
}

export async function deleteAnswer(id: string): Promise<void> {
  const aid = Id.parse(id);
  const { supabase } = await requireUser();
  await supabase.from("screening_answers").delete().eq("id", aid);
  revalidatePath("/writing/answers");
}

// ---------------------------------------------------------------------------
// LinkedIn rewrite
// ---------------------------------------------------------------------------

export type LinkedInState = { error?: string };

export async function generateLinkedIn(_prev: LinkedInState, form: FormData): Promise<LinkedInState> {
  const roles = (opt(form.get("roles")) ?? "")
    .split(",")
    .map((r) => r.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 5);
  const { supabase, user } = await requireUser();
  const profile = await getProfile(supabase);
  if (!profile || profile.experience.length + profile.projects.length === 0)
    return { error: "Add your experience to your profile first. The rewrite only uses facts from it." };
  try {
    const res = await rewriteLinkedIn(claudeWriter, { profile, targetRoles: roles });
    await saveDraft(supabase, user.id, "linkedin", null, { ...res.output, roles }, res.grounding);
  } catch (e) {
    return { error: writerErrorMessage(e) };
  }
  revalidatePath("/writing/linkedin");
  return {};
}
