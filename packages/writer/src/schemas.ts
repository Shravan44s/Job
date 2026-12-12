import { z } from "zod";

/*
 * Output schemas for Claude structured outputs. Keep them to plain types: length limits are
 * enforced after generation (see `clip`), because JSON-schema constraints like maxLength
 * are not all supported by constrained decoding.
 */

export const CoverLetterOutput = z.object({
  letter: z.string().describe("The full cover letter, plain text, paragraphs separated by blank lines"),
});

export const ScreeningAnswerOutput = z.object({
  answer: z.string(),
  needsInput: z
    .array(z.string())
    .describe("Facts the answer needs that are not in the profile; each also appears as a [placeholder] in the answer"),
});

export const ReferralChannelSchema = z.enum(["linkedin_note", "linkedin_message", "email"]);

export const ReferralMessageOutput = z.object({
  subject: z.string().describe("Email subject line; empty string for LinkedIn"),
  message: z.string(),
});

export const InterviewPrepOutput = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      category: z.enum(["behavioral", "technical", "role", "company"]),
      why: z.string().describe("Which part of the job description this question probes"),
      tip: z.string().describe("How this candidate should approach it, citing their own experience"),
    }),
  ),
  stories: z.array(
    z.object({
      title: z.string(),
      sourceId: z.string().describe("The [id] of the experience or project this story comes from"),
      situation: z.string(),
      task: z.string(),
      action: z.string(),
      result: z.string(),
      useFor: z.array(z.string()).describe("Short labels of the questions this story answers"),
    }),
  ),
  companyBrief: z.object({
    summary: z.string().describe("What the company and team appear to do, from the posting only"),
    priorities: z.array(z.string()).describe("What they most want in this hire"),
    talkingPoints: z.array(z.string()).describe("Where the candidate's real experience matches those priorities"),
    gaps: z.array(z.string()).describe("Requirements the profile does not show, and how to address them honestly"),
    questionsToAsk: z.array(z.string()),
  }),
});

export const PracticeTurnOutput = z.object({
  feedback: z
    .object({
      score: z.number().describe("1 (weak) to 5 (excellent)"),
      strengths: z.array(z.string()),
      improve: z.array(z.string()),
    })
    .nullable()
    .describe("Feedback on the candidate's last answer; null when there is no answer yet"),
  nextQuestion: z.string().describe("The next interview question; empty string when the interview is over"),
  done: z.boolean(),
});

export const LinkedInOutput = z.object({
  headlines: z.array(z.string()).describe("Three alternative headlines"),
  about: z.string().describe("The About section, plain text"),
});

export const PracticeMessageSchema = z.object({
  role: z.enum(["interviewer", "candidate"]),
  text: z.string().trim().min(1).max(4000),
});

export type CoverLetter = z.infer<typeof CoverLetterOutput>;
export type ScreeningAnswer = z.infer<typeof ScreeningAnswerOutput>;
export type ReferralChannel = z.infer<typeof ReferralChannelSchema>;
export type ReferralMessage = z.infer<typeof ReferralMessageOutput>;
export type InterviewPrep = z.infer<typeof InterviewPrepOutput>;
export type PracticeTurn = z.infer<typeof PracticeTurnOutput>;
export type PracticeMessage = z.infer<typeof PracticeMessageSchema>;
export type LinkedInRewrite = z.infer<typeof LinkedInOutput>;

/** Trim to a character budget at a word boundary. */
export function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.6 ? cut.slice(0, at) : cut).trimEnd();
}
