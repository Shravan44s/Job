"use server";
import Anthropic from "@anthropic-ai/sdk";
import { normalizeImportedResume, type ProfileInput } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";
import { isClaudeConfigured } from "@/lib/ai";
import { MAX_RESUME_BYTES, ResumeParseError, extractResume, sniffResume } from "@/lib/resume-parser";

export type ImportResumeResult = { ok: true; profile: ProfileInput } | { ok: false; error: string };

/**
 * Reads an uploaded PDF or DOCX resume with Claude and returns a profile draft for the editor.
 * Nothing is saved here: the user reviews the draft and saves it with the normal profile form.
 * The file itself is never stored.
 */
export async function importResume(form: FormData): Promise<ImportResumeResult> {
  const { user } = await requireUser();
  if (!isClaudeConfigured()) return { ok: false, error: "Resume import isn't set up on this server." };

  const file = form.get("resume");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a PDF or Word file." };
  if (file.size > MAX_RESUME_BYTES) return { ok: false, error: "That file is over 4 MB." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffResume(bytes);
  if (!kind) return { ok: false, error: "Only PDF and Word (.docx) files are supported." };

  try {
    const raw = await extractResume(bytes, kind);
    const profile = normalizeImportedResume(raw, {
      fullName: (user.user_metadata?.full_name as string | undefined) ?? "",
      email: user.email ?? "",
    });
    await audit(user.id, "profile.import_resume", { type: "profile" }, {
      kind,
      bytes: file.size,
      roles: profile.experience?.length ?? 0,
    });
    return { ok: true, profile };
  } catch (err) {
    if (err instanceof ResumeParseError) return { ok: false, error: err.message };
    if (err instanceof Anthropic.RateLimitError) return { ok: false, error: "Too many imports right now. Try again in a minute." };
    if (err instanceof Anthropic.BadRequestError) {
      console.error("importResume bad request", err.message);
      return { ok: false, error: "That file couldn't be read. If it's a scanned or password-protected PDF, try a Word file." };
    }
    console.error("importResume", err);
    return { ok: false, error: "Couldn't read your resume. Try again." };
  }
}
