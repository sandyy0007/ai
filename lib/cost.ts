import type { CostLineItem, PipelineStage, ProviderId } from "@/lib/types";

interface TokenRate {
  inputPerMillion: number;
  outputPerMillion: number;
}

export const COST_TABLE: Record<string, TokenRate> = {
  "openai:gpt-4o": { inputPerMillion: 5, outputPerMillion: 15 },
  "openai:gpt-4o-mini": { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  "anthropic:claude-3-5-sonnet-latest": { inputPerMillion: 3, outputPerMillion: 15 },
  "anthropic:claude-3-haiku-latest": { inputPerMillion: 0.25, outputPerMillion: 1.25 },
  "groq:llama-3.1-8b-instant": { inputPerMillion: 0.05, outputPerMillion: 0.08 },
  "gemini:gemini-1.5-flash": { inputPerMillion: 0.075, outputPerMillion: 0.3 },
  "gemini:gemini-1.5-pro": { inputPerMillion: 1.25, outputPerMillion: 5 },
  "google_ai:gemini-1.5-flash": { inputPerMillion: 0.075, outputPerMillion: 0.3 },
  "deepseek:deepseek-chat": { inputPerMillion: 0.14, outputPerMillion: 0.28 },
  "deepseek:deepseek-coder": { inputPerMillion: 0.14, outputPerMillion: 0.28 },
  "openrouter:openai/gpt-4o": { inputPerMillion: 5, outputPerMillion: 15 },
  "openrouter:openai/gpt-4o-mini": { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  "openrouter:anthropic/claude-3.5-sonnet": { inputPerMillion: 3, outputPerMillion: 15 },
  "openrouter:meta-llama/llama-3.1-8b-instruct": { inputPerMillion: 0.08, outputPerMillion: 0.08 },
  "mistral:mistral-large-latest": { inputPerMillion: 2, outputPerMillion: 6 },
  "mistral:open-mixtral-8x7b": { inputPerMillion: 0.7, outputPerMillion: 0.7 },
  "local:heuristic-local": { inputPerMillion: 0, outputPerMillion: 0 }
};

export function estimateTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateCost(
  stage: PipelineStage | "repair",
  provider: ProviderId,
  model: string,
  inputTokens: number,
  outputTokens: number
): CostLineItem {
  const rate = COST_TABLE[`${provider}:${model}`] ?? {
    inputPerMillion: 1,
    outputPerMillion: 3
  };
  const estimatedUsd =
    (inputTokens / 1_000_000) * rate.inputPerMillion +
    (outputTokens / 1_000_000) * rate.outputPerMillion;

  return {
    stage,
    provider,
    model,
    inputTokens,
    outputTokens,
    estimatedUsd: Number(estimatedUsd.toFixed(6))
  };
}
