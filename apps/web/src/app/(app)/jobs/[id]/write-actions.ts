"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  buildInterviewPrep,
  checkGrounding,
  draftCoverLetter,
  draftReferralRequest,
  practiceTurn,
  PracticeMessageSchema,
  ReferralChannelSchema,
  type GroundingResult,
  type PracticeTurn,
} from "@jobpilot/writer";
import { requireUser } from "@/lib/supabase/server";
import { claudeWriter, writerErrorMessage } from "@/lib/ai-writer";
import { getProfile } from "@/lib/pipeline";
import { loadContext, saveDraft } from "@/lib/writing";

const Id = z.uuid();
const opt = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

// ---------------------------------------------------------------------------
// Cover letter
// ---------------------------------------------------------------------------

export type CoverLetterState = { letter?: string; grounding?: GroundingResult; error?: string; saved?: boolean };

const ToneSchema = z.enum(["formal", "warm", "concise"]).catch("warm");

export async function generateCoverLetter(jobId: string, _prev: CoverLetterState, form: FormData): Promise<CoverLetterState> {
  const id = Id.parse(jobId);
  const { supabase, user } = await requireUser();
  const ctx = await loadContext(supabase, id);
  if ("error" in ctx) return { error: ctx.error };
  try {
    const notes = opt(form.get("notes"))?.slice(0, 2000);
    const res = await draftCoverLetter(claudeWriter, { ...ctx, tone: ToneSchema.parse(form.get("tone")), notes });
    await saveDraft(supabase, user.id, "cover_letter", id, { letter: res.output.letter, notes }, res.grounding);
    revalidatePath(`/jobs/${id}/cover-letter`);
    return { letter: res.output.letter, grounding: res.grounding };
  } catch (e) {
    return { error: writerErrorMessage(e) };
  }
}

export async function saveCoverLetter(jobId: string, _prev: CoverLetterState, form: FormData): Promise<CoverLetterState> {
  const id = Id.parse(jobId);
  const letter = z.string().trim().min(1).max(6000).safeParse(form.get("letter"));
  if (!letter.success) return { error: "The letter is empty or too long." };
  const { supabase, user } = await requireUser();
  const profile = await getProfile(supabase);
  // Re-check the user's edits so the fact-check note stays accurate.
  const grounding = profile ? checkGrounding(letter.data, profile) : null;
  try {
    await saveDraft(supabase, user.id, "cover_letter", id, { letter: letter.data }, grounding, null);
  } catch (e) {
    console.error(e);
    return { error: "Couldn't save. Try again." };
  }
  revalidatePath(`/jobs/${id}/cover-letter`);
  return { letter: letter.data, grounding: grounding ?? undefined, saved: true };
}

// ---------------------------------------------------------------------------
// Referral contacts
// ---------------------------------------------------------------------------

const RelationshipSchema = z.enum(["colleague", "alumni", "friend", "recruiter", "hiring_manager", "other"]);
const OutreachStatusSchema = z.enum(["not_contacted", "drafted", "sent", "replied", "referred", "declined"]);

const ContactSchema = z.object({
  name: z.string().trim().min(1).max(200),
  role: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  relationship: RelationshipSchema,
  email: z.email().max(254).optional(),
  linkedin_url: z.url({ protocol: /^https?$/ }).max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export type ContactFormState = { error?: string; ok?: boolean };

export async function addContact(jobId: string, _prev: ContactFormState, form: FormData): Promise<ContactFormState> {
  const id = Id.parse(jobId);
  const parsed = ContactSchema.safeParse({
    name: opt(form.get("name")),
    role: opt(form.get("role")),
    company: opt(form.get("company")),
    relationship: opt(form.get("relationship")) ?? "other",
    email: opt(form.get("email")),
    linkedin_url: opt(form.get("linkedin_url")),
    notes: opt(form.get("notes")),
  });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return { error: field === "email" ? "Check the email address." : field === "linkedin_url" ? "Use a full https:// link." : "Add a name." };
  }
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("contacts").insert({ ...parsed.data, user_id: user.id, job_id: id });
  if (error) {
    console.error("addContact", error.message);
    return { error: "Couldn't save the contact." };
  }
  revalidatePath(`/jobs/${id}/referrals`);
  return { ok: true };
}

export type ReferralDraftState = { subject?: string; message?: string; grounding?: GroundingResult; error?: string };

export async function draftReferral(contactId: string, _prev: ReferralDraftState, form: FormData): Promise<ReferralDraftState> {
  const cid = Id.parse(contactId);
  const channel = ReferralChannelSchema.catch("linkedin_message").parse(form.get("channel"));
  const { supabase } = await requireUser();
  const { data: contact } = await supabase
    .from("contacts")
    .select("id, job_id, name, role, company, relationship, notes, status")
    .eq("id", cid)
    .maybeSingle();
  if (!contact?.job_id) return { error: "Contact not found." };
  const ctx = await loadContext(supabase, contact.job_id);
  if ("error" in ctx) return { error: ctx.error };
  try {
    const res = await draftReferralRequest(claudeWriter, {
      ...ctx,
      contact: { ...contact, relationship: String(contact.relationship).replace("_", " ") },
      channel,
    });
    await supabase
      .from("contacts")
      .update({
        draft_channel: channel,
        draft_subject: res.output.subject || null,
        draft_message: res.output.message,
        ...(contact.status === "not_contacted" ? { status: "drafted" } : {}),
      })
      .eq("id", cid);
    revalidatePath(`/jobs/${contact.job_id}/referrals`);
    return { ...res.output, grounding: res.grounding };
  } catch (e) {
    return { error: writerErrorMessage(e) };
  }
}

export async function updateContact(contactId: string, form: FormData): Promise<void> {
  const cid = Id.parse(contactId);
  const status = OutreachStatusSchema.parse(form.get("status"));
  const message = z.string().max(5000).optional().parse(opt(form.get("draft_message")));
  const subject = z.string().max(200).optional().parse(opt(form.get("draft_subject")));
  const { supabase } = await requireUser();
  const { data: before } = await supabase.from("contacts").select("job_id, status").eq("id", cid).maybeSingle();
  if (!before) return;
  await supabase
    .from("contacts")
    .update({
      status,
      ...(form.has("draft_message") ? { draft_message: message ?? null, draft_subject: subject ?? null } : {}),
      ...(status === "sent" && before.status !== "sent" ? { last_contacted_at: new Date().toISOString() } : {}),
    })
    .eq("id", cid);
  revalidatePath(`/jobs/${before.job_id}/referrals`);
}

export async function deleteContact(contactId: string): Promise<void> {
  const cid = Id.parse(contactId);
  const { supabase } = await requireUser();
  const { data } = await supabase.from("contacts").delete().eq("id", cid).select("job_id").maybeSingle();
  if (data?.job_id) revalidatePath(`/jobs/${data.job_id}/referrals`);
}

// ---------------------------------------------------------------------------
// Interview prep + practice
// ---------------------------------------------------------------------------

export type PrepState = { error?: string };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- form-action signature
export async function generateInterviewPrep(jobId: string, _prev: PrepState, _form?: FormData): Promise<PrepState> {
  const id = Id.parse(jobId);
  const { supabase, user } = await requireUser();
  const ctx = await loadContext(supabase, id);
  if ("error" in ctx) return { error: ctx.error };
  try {
    const res = await buildInterviewPrep(claudeWriter, ctx);
    await saveDraft(supabase, user.id, "interview_prep", id, res.output, res.grounding);
  } catch (e) {
    return { error: writerErrorMessage(e) };
  }
  revalidatePath(`/jobs/${id}/interview`);
  return {};
}

const TranscriptSchema = z.array(PracticeMessageSchema).max(40);

export async function practiceInterview(
  jobId: string,
  transcript: unknown,
): Promise<{ turn?: PracticeTurn; error?: string }> {
  const id = Id.parse(jobId);
  const parsed = TranscriptSchema.safeParse(transcript);
  if (!parsed.success) return { error: "That answer is too long. Keep it under 4,000 characters." };
  const { supabase } = await requireUser();
  const ctx = await loadContext(supabase, id);
  if ("error" in ctx) return { error: ctx.error };
  try {
    return { turn: await practiceTurn(claudeWriter, { ...ctx, transcript: parsed.data }) };
  } catch (e) {
    return { error: writerErrorMessage(e) };
  }
}
