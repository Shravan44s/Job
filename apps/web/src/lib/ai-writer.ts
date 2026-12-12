import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { StructuredLlm } from "@jobpilot/writer";
import { claudeModel, getClient as getClaudeClient, isClaudeConfigured } from "@/lib/ai";

/*
 * Claude adapter for the writing tools (cover letters, answers, referral messages, interview prep,
 * LinkedIn). Shares the client, env vars and request settings with the resume tailor in lib/ai.ts.
 */

export const isWriterConfigured = isClaudeConfigured;
export const writerModel = claudeModel;

/** A failure the UI can show as-is. */
export class WriterError extends Error {}

function getClient(): Anthropic {
  if (!isClaudeConfigured()) throw new WriterError("AI writing isn't set up yet: add ANTHROPIC_API_KEY to the server env.");
  return getClaudeClient();
}

export const claudeWriter: StructuredLlm = async ({ system, prompt, schema, maxTokens }) => {
  const res = await getClient().beta.messages.parse({
    model: writerModel(),
    max_tokens: maxTokens ?? 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new WriterError("Claude declined to write this. Try rewording your input.");
  if (res.stop_reason === "max_tokens") throw new WriterError("The draft ran too long and was cut off. Try again.");
  if (res.parsed_output == null) throw new WriterError("Claude returned an unexpected format. Try again.");
  return res.parsed_output;
};

/** Turn any failure into a message safe to show the user. */
export function writerErrorMessage(e: unknown): string {
  if (e instanceof WriterError) return e.message;
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy right now. Wait a minute and try again.";
  if (e instanceof Anthropic.AuthenticationError) return "The Claude API key is invalid. Check ANTHROPIC_API_KEY.";
  console.error("AI writer failed", e);
  return "Couldn't reach Claude. Try again.";
}
