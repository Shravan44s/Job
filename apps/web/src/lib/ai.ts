import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AI_TAILOR_JSON_SCHEMA, type TailorCompleter } from "@jobpilot/ats";

const DEFAULT_MODEL = "claude-opus-5-5";

export function isClaudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function claudeModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

let client: Anthropic | null = null;
/** Shared Claude client (tailoring, resume import and the writing tools). */
export function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY. The SDK already retries rate limits and transient errors.
  client ??= new Anthropic({ timeout: 90_000, maxRetries: 2 });
  return client;
}

export class ClaudeTailorError extends Error {}

/**
 * A TailorCompleter backed by the Claude API: one structured-output request per attempt.
 * Server-side fallback is on, so a safety-classifier decline is retried on a fallback model
 * inside the same call; if the whole chain declines we throw and the caller falls back.
 */
export const claudeCompleter: TailorCompleter = async ({ system, user }) => {
  const response = await getClient().beta.messages.create({
    model: claudeModel(),
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: AI_TAILOR_JSON_SCHEMA as unknown as Record<string, unknown> },
    },
    system,
    messages: [{ role: "user", content: user }],
  });

  if (response.stop_reason === "refusal") throw new ClaudeTailorError("Claude declined to tailor this resume");
  if (response.stop_reason === "max_tokens") throw new ClaudeTailorError("Claude's response was cut off");

  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ClaudeTailorError("Claude returned malformed JSON");
  }
};
