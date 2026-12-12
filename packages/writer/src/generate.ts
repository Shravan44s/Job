import type { z } from "zod";
import type { Profile } from "@jobpilot/core";
import { jobFacts, profileFacts, type JobFacts } from "./facts";
import { checkGrounding, mergeGrounding, placeholdersIn, type GroundingResult } from "./ground";
import {
  COVER_LETTER_SYSTEM,
  INTERVIEW_PREP_SYSTEM,
  LINKEDIN_SYSTEM,
  PRACTICE_SYSTEM,
  REFERRAL_SYSTEM,
  SCREENING_SYSTEM,
} from "./prompts";
import {
  clip,
  CoverLetterOutput,
  InterviewPrepOutput,
  LinkedInOutput,
  PracticeTurnOutput,
  ReferralMessageOutput,
  ScreeningAnswerOutput,
  type CoverLetter,
  type InterviewPrep,
  type LinkedInRewrite,
  type PracticeMessage,
  type PracticeTurn,
  type ReferralChannel,
  type ReferralMessage,
  type ScreeningAnswer,
} from "./schemas";

export interface StructuredRequest<S extends z.ZodType> {
  /** Stable system prompt (cached). */
  system: string;
  /** Per-call content: profile, job and task inputs. */
  prompt: string;
  schema: S;
  maxTokens?: number;
}

/**
 * The model call the writing tools depend on: one request, one schema-valid object back.
 * The web app implements it with Claude structured outputs; tests pass a fake.
 */
export type StructuredLlm = <S extends z.ZodType>(req: StructuredRequest<S>) => Promise<z.infer<S>>;

export interface Grounded<T> {
  output: T;
  grounding: GroundingResult;
  attempts: number;
}

/**
 * Generate, fact-check, and on failure regenerate once with the issues spelled out.
 * If the second draft still fails, it is returned with its issues so the UI can flag them;
 * the user always reviews and edits before anything is sent.
 */
export async function generateGrounded<S extends z.ZodType>(
  llm: StructuredLlm,
  req: StructuredRequest<S>,
  check: (out: z.infer<S>) => GroundingResult,
  maxAttempts = 2,
): Promise<Grounded<z.infer<S>>> {
  let prompt = req.prompt;
  let last: Grounded<z.infer<S>> | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const output = await llm({ ...req, prompt });
    const grounding = check(output);
    last = { output, grounding, attempts: attempt };
    if (grounding.ok) return last;
    prompt =
      `${req.prompt}\n\n<fact_check>\nYour previous draft failed the fact check:\n` +
      grounding.issues.map((i) => `- ${i.message}`).join("\n") +
      `\nRewrite it without these claims. Use a [placeholder] if the fact is needed but missing.\n</fact_check>`;
  }
  return last!;
}

const profileBlock = (p: Profile) => `<profile>\n${profileFacts(p)}\n</profile>`;
const jobBlock = (j: JobFacts) => `<job>\n${jobFacts(j)}\n</job>`;
const notesBlock = (notes?: string) => (notes?.trim() ? `\n<notes>\n${notes.trim().slice(0, 2000)}\n</notes>` : "");

// ---------------------------------------------------------------------------
// Cover letter
// ---------------------------------------------------------------------------

export async function draftCoverLetter(
  llm: StructuredLlm,
  input: { profile: Profile; job: JobFacts; tone?: "formal" | "warm" | "concise"; notes?: string; now?: Date },
): Promise<Grounded<CoverLetter>> {
  const tone = input.tone ?? "warm";
  const res = await generateGrounded(
    llm,
    {
      system: COVER_LETTER_SYSTEM,
      prompt: `${profileBlock(input.profile)}\n\n${jobBlock(input.job)}${notesBlock(input.notes)}\n\nTone: ${tone}.`,
      schema: CoverLetterOutput,
      maxTokens: 4000,
    },
    (o) => checkGrounding(o.letter, input.profile, { allowedText: input.notes, now: input.now }),
  );
  return { ...res, output: { letter: clip(res.output.letter, 4000) } };
}

// ---------------------------------------------------------------------------
// Screening answers
// ---------------------------------------------------------------------------

export interface SavedAnswer {
  question: string;
  answer: string;
}

export async function draftScreeningAnswer(
  llm: StructuredLlm,
  input: { profile: Profile; question: string; job?: JobFacts; bank?: SavedAnswer[]; maxWords?: number; now?: Date },
): Promise<Grounded<ScreeningAnswer>> {
  const maxWords = input.maxWords ?? 150;
  const bank = (input.bank ?? []).slice(0, 15);
  const bankText = bank.length
    ? `\n\n<saved_answers>\n${bank.map((b) => `Q: ${b.question}\nA: ${b.answer}`).join("\n\n")}\n</saved_answers>`
    : "";
  const res = await generateGrounded(
    llm,
    {
      system: SCREENING_SYSTEM,
      prompt:
        `${profileBlock(input.profile)}${input.job ? `\n\n${jobBlock(input.job)}` : ""}${bankText}\n\n` +
        `<question>\n${input.question.slice(0, 1000)}\n</question>\n\nWord limit: ${maxWords}.`,
      schema: ScreeningAnswerOutput,
      maxTokens: 2000,
    },
    // Saved answers were written or approved by the user, so their facts count as theirs.
    (o) => checkGrounding(o.answer, input.profile, { allowedText: bank.map((b) => b.answer).join("\n"), now: input.now }),
  );
  const answer = clip(res.output.answer, 5000);
  return { ...res, output: { answer, needsInput: [...new Set([...res.output.needsInput, ...placeholdersIn(answer)])] } };
}

// ---------------------------------------------------------------------------
// Referral requests
// ---------------------------------------------------------------------------

export interface ReferralContact {
  name: string;
  relationship: string;
  role?: string | null;
  company?: string | null;
  notes?: string | null;
}

export const CHANNEL_LIMIT: Record<ReferralChannel, number> = {
  linkedin_note: 300,
  linkedin_message: 1900,
  email: 3000,
};

export async function draftReferralRequest(
  llm: StructuredLlm,
  input: { profile: Profile; job: JobFacts; contact: ReferralContact; channel: ReferralChannel; now?: Date },
): Promise<Grounded<ReferralMessage>> {
  const c = input.contact;
  const contactText = [
    `Name: ${c.name}`,
    `Relationship to candidate: ${c.relationship}`,
    c.role ? `Their role: ${c.role}` : "",
    c.company ? `Their company: ${c.company}` : "",
    c.notes ? `Notes: ${c.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const res = await generateGrounded(
    llm,
    {
      system: REFERRAL_SYSTEM,
      prompt: `${profileBlock(input.profile)}\n\n${jobBlock(input.job)}\n\n<contact>\n${contactText}\n</contact>\n\nChannel: ${input.channel}.`,
      schema: ReferralMessageOutput,
      maxTokens: 2000,
    },
    (o) =>
      checkGrounding(`${o.subject}\n${o.message}`, input.profile, {
        allowedText: `${contactText}\n${input.job.title}\n${input.job.company}`,
        now: input.now,
      }),
  );
  return {
    ...res,
    output: {
      subject: input.channel === "email" ? clip(res.output.subject, 150) : "",
      message: clip(res.output.message, CHANNEL_LIMIT[input.channel]),
    },
  };
}

// ---------------------------------------------------------------------------
// Interview prep
// ---------------------------------------------------------------------------

export async function buildInterviewPrep(
  llm: StructuredLlm,
  input: { profile: Profile; job: JobFacts; now?: Date },
): Promise<Grounded<InterviewPrep>> {
  const ids = new Set([...input.profile.experience.map((e) => e.id), ...input.profile.projects.map((p) => p.id)]);
  return generateGrounded(
    llm,
    {
      system: INTERVIEW_PREP_SYSTEM,
      prompt: `${profileBlock(input.profile)}\n\n${jobBlock(input.job)}`,
      schema: InterviewPrepOutput,
      maxTokens: 12000,
    },
    (o) =>
      mergeGrounding(
        // Questions and the company brief describe the job, so only the candidate's own claims are checked.
        ...o.stories.map((s) => {
          const g = checkGrounding([s.situation, s.task, s.action, s.result].join("\n"), input.profile, { now: input.now });
          return ids.has(s.sourceId)
            ? g
            : { ok: false, issues: [...g.issues, { kind: "source" as const, value: s.sourceId, message: `Story "${s.title}" is not tied to an entry in your profile` }] };
        }),
        ...o.companyBrief.talkingPoints.map((t) => checkGrounding(t, input.profile, { now: input.now })),
      ),
  );
}

// ---------------------------------------------------------------------------
// Text practice interview
// ---------------------------------------------------------------------------

export const PRACTICE_MAX_TURNS = 30;

export async function practiceTurn(
  llm: StructuredLlm,
  input: { profile: Profile; job: JobFacts; transcript: PracticeMessage[] },
): Promise<PracticeTurn> {
  const transcript = input.transcript.slice(-PRACTICE_MAX_TURNS);
  const lines = transcript.map((m) => `<${m.role}>\n${m.text}\n</${m.role}>`).join("\n");
  const out = await llm({
    system: PRACTICE_SYSTEM,
    prompt:
      `${profileBlock(input.profile)}\n\n${jobBlock(input.job)}\n\n<transcript>\n${lines || "(not started)"}\n</transcript>\n\n` +
      (transcript.length ? "Respond to the candidate's last answer." : "Start the interview with a short greeting folded into the first question."),
    schema: PracticeTurnOutput,
    maxTokens: 2000,
  });
  const score = out.feedback ? Math.min(5, Math.max(1, Math.round(out.feedback.score))) : 0;
  return { ...out, feedback: out.feedback ? { ...out.feedback, score } : null };
}

// ---------------------------------------------------------------------------
// LinkedIn rewrite
// ---------------------------------------------------------------------------

export async function rewriteLinkedIn(
  llm: StructuredLlm,
  input: { profile: Profile; targetRoles: string[]; now?: Date },
): Promise<Grounded<LinkedInRewrite>> {
  const roles = input.targetRoles.length ? input.targetRoles : input.profile.preferences.roles;
  const res = await generateGrounded(
    llm,
    {
      system: LINKEDIN_SYSTEM,
      prompt: `${profileBlock(input.profile)}\n\n<target_roles>\n${roles.join(", ") || "(infer from the profile)"}\n</target_roles>`,
      schema: LinkedInOutput,
      maxTokens: 4000,
    },
    (o) => checkGrounding([...o.headlines.slice(0, 3), o.about].join("\n"), input.profile, { allowedText: roles.join(", "), now: input.now }),
  );
  return {
    ...res,
    output: { headlines: res.output.headlines.slice(0, 3).map((h) => clip(h, 220)), about: clip(res.output.about, 2600) },
  };
}
