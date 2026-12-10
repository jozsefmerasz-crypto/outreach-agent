import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod/v4";

export const MODEL = "claude-opus-5-5";
// Server-side fallback: if a request is declined by a safety classifier,
// the API re-runs it on a suitable fallback model inside the same call.
const BETAS: Anthropic.Beta.AnthropicBeta[] = ["server-side-fallback-2026-07-01"];

let _client: Anthropic | null = null;
export function claude() {
  if (!_client) _client = new Anthropic(); // reads ANTHROPIC_API_KEY
  return _client;
}

export class ClaudeRefusal extends Error {}

/**
 * Open-ended research with Anthropic's web search tool.
 * Returns the model's final written report (text blocks joined).
 */
export async function research(opts: {
  system: string;
  prompt: string;
  maxSearches?: number;
  effort?: "low" | "medium" | "high";
}): Promise<string> {
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: opts.maxSearches ?? 15 },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  let container: string | undefined;
  let text = "";

  for (let attempt = 0; attempt < 6; attempt++) {
    const stream = claude().beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      betas: BETAS,
      fallbacks: "default",
      output_config: { effort: opts.effort ?? "medium" },
      system: opts.system,
      tools,
      messages,
      ...(container ? { container } : {}),
    });
    const msg = await stream.finalMessage();
    if (msg.container?.id) container = msg.container.id;

    if (msg.stop_reason === "refusal") throw new ClaudeRefusal(msg.stop_details?.explanation ?? "declined");
    for (const block of msg.content) if (block.type === "text") text += block.text;

    if (msg.stop_reason === "pause_turn") {
      // Server paused its search loop: send the turn back unchanged to resume.
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    return text;
  }
  return text;
}

/** Turn free text into typed data with structured outputs (no tools). */
export async function extract<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  prompt: string;
  effort?: "low" | "medium" | "high";
}): Promise<z.infer<S>> {
  const msg = await claude().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: BETAS,
    fallbacks: "default",
    output_config: { effort: opts.effort ?? "low", format: betaZodOutputFormat(opts.schema) },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  });
  if (msg.stop_reason === "refusal") throw new ClaudeRefusal(msg.stop_details?.explanation ?? "declined");
  if (msg.parsed_output == null) throw new Error(`Could not parse model output (stop_reason=${msg.stop_reason})`);
  return msg.parsed_output as z.infer<S>;
}
