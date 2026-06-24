import { estimateCost, estimateTokens } from "@/lib/cost";
import { getConfiguredRoute, routingConfig } from "@/lib/routing-config";
import type { CostLineItem, PipelineStage, ProviderId } from "@/lib/types";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ProviderCallResult {
  text: string;
  cost: CostLineItem;
  provider: ProviderId;
  model: string;
}

interface ProviderUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export class ProviderHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ProviderHttpError";
    this.status = status;
  }
}

function envForProvider(provider: ProviderId) {
  const envMap: Record<ProviderId, string | undefined> = {
    openai: process.env.OPENAI_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
    groq: process.env.GROQ_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
    google_ai: process.env.GOOGLE_AI_API_KEY,
    deepseek: process.env.DEEPSEEK_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    mistral: process.env.MISTRAL_API_KEY,
    local: "local"
  };

  return envMap[provider];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function getString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function getNumber(value: unknown) {
  return typeof value === "number" ? value : undefined;
}

function getArray(value: unknown) {
  return Array.isArray(value) ? value : undefined;
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>
) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new ProviderHttpError(response.status, await response.text());
  }

  return response.json() as Promise<unknown>;
}

function parseOpenAiCompatible(value: unknown): { text: string; usage: ProviderUsage } {
  const root = asRecord(value);
  const firstChoice = getArray(root?.choices)?.[0];
  const message = asRecord(asRecord(firstChoice)?.message);
  const usage = asRecord(root?.usage);

  return {
    text: getString(message?.content) ?? "",
    usage: {
      inputTokens: getNumber(usage?.prompt_tokens),
      outputTokens: getNumber(usage?.completion_tokens)
    }
  };
}

function parseAnthropic(value: unknown): { text: string; usage: ProviderUsage } {
  const root = asRecord(value);
  const parts = getArray(root?.content) ?? [];
  const text = parts
    .map((part) => getString(asRecord(part)?.text))
    .filter((part): part is string => Boolean(part))
    .join("\n");
  const usage = asRecord(root?.usage);

  return {
    text,
    usage: {
      inputTokens: getNumber(usage?.input_tokens),
      outputTokens: getNumber(usage?.output_tokens)
    }
  };
}

function parseGemini(value: unknown): { text: string; usage: ProviderUsage } {
  const root = asRecord(value);
  const candidate = getArray(root?.candidates)?.[0];
  const content = asRecord(asRecord(candidate)?.content);
  const parts = getArray(content?.parts) ?? [];
  const text = parts
    .map((part) => getString(asRecord(part)?.text))
    .filter((part): part is string => Boolean(part))
    .join("\n");
  const usage = asRecord(root?.usageMetadata);

  return {
    text,
    usage: {
      inputTokens: getNumber(usage?.promptTokenCount),
      outputTokens: getNumber(usage?.candidatesTokenCount)
    }
  };
}

function messagesToPrompt(messages: ChatMessage[]) {
  return messages.map((message) => `${message.role}: ${message.content}`).join("\n\n");
}

async function callOpenAiCompatible(
  provider: ProviderId,
  model: string,
  messages: ChatMessage[],
  apiKey: string
) {
  const baseUrls: Partial<Record<ProviderId, string>> = {
    openai: "https://api.openai.com/v1/chat/completions",
    groq: "https://api.groq.com/openai/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    mistral: "https://api.mistral.ai/v1/chat/completions"
  };
  const url = baseUrls[provider];

  if (!url) {
    throw new Error(`Provider ${provider} is not OpenAI compatible.`);
  }

  const json = await postJson(
    url,
    {
      Authorization: `Bearer ${apiKey}`,
      ...(provider === "openrouter"
        ? {
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "OneAtlas AppSpec Pipeline"
          }
        : {})
    },
    {
      model,
      messages,
      temperature: 0.1,
      response_format: { type: "json_object" }
    }
  );

  return parseOpenAiCompatible(json);
}

async function callAnthropic(model: string, messages: ChatMessage[], apiKey: string) {
  const system = messages.find((message) => message.role === "system")?.content ?? "";
  const userMessages = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content
    }));

  const json = await postJson(
    "https://api.anthropic.com/v1/messages",
    {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    {
      model,
      max_tokens: 3000,
      temperature: 0.1,
      system,
      messages: userMessages
    }
  );

  return parseAnthropic(json);
}

async function callGemini(
  provider: "gemini" | "google_ai",
  model: string,
  messages: ChatMessage[],
  apiKey: string
) {
  const prompt = messagesToPrompt(messages);
  const json = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {},
    {
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    }
  );

  return parseGemini(json);
}

async function callProvider(
  provider: ProviderId,
  model: string,
  messages: ChatMessage[]
) {
  const apiKey = envForProvider(provider);
  if (!apiKey || provider === "local") {
    throw new Error(`Provider ${provider} is not configured.`);
  }

  if (
    provider === "openai" ||
    provider === "groq" ||
    provider === "deepseek" ||
    provider === "openrouter" ||
    provider === "mistral"
  ) {
    return callOpenAiCompatible(provider, model, messages, apiKey);
  }

  if (provider === "anthropic") {
    return callAnthropic(model, messages, apiKey);
  }

  if (provider === "gemini" || provider === "google_ai") {
    return callGemini(provider, model, messages, apiKey);
  }

  throw new Error(`Unsupported provider ${provider}.`);
}

export async function generateWithGateway(
  stage: PipelineStage | "repair",
  messages: ChatMessage[],
  localOutputFactory: () => unknown
): Promise<{ output: unknown; cost: CostLineItem }> {
  const mode = process.env.AI_PROVIDER_MODE ?? "local";
  const route = getConfiguredRoute(stage);
  const inputText = messagesToPrompt(messages);

  if (mode !== "live") {
    const output = localOutputFactory();
    const outputText = JSON.stringify(output);
    return {
      output,
      cost: estimateCost(
        stage,
        "local",
        "heuristic-local",
        estimateTokens(inputText),
        estimateTokens(outputText)
      )
    };
  }

  try {
    const result = await callProvider(route.provider, route.model, messages);
    return {
      output: result.text,
      cost: estimateCost(
        stage,
        route.provider,
        route.model,
        result.usage.inputTokens ?? estimateTokens(inputText),
        result.usage.outputTokens ?? estimateTokens(result.text)
      )
    };
  } catch (error) {
    const shouldOpenRouterFallback =
      error instanceof ProviderHttpError && (error.status === 429 || error.status >= 500);
    const fallbackRoute = shouldOpenRouterFallback
      ? routingConfig[stage].openRouterFallback
      : routingConfig[stage].fallback;
    const result = await callProvider(fallbackRoute.provider, fallbackRoute.model, messages);

    return {
      output: result.text,
      cost: estimateCost(
        stage,
        fallbackRoute.provider,
        fallbackRoute.model,
        result.usage.inputTokens ?? estimateTokens(inputText),
        result.usage.outputTokens ?? estimateTokens(result.text)
      )
    };
  }
}
