import type { PipelineStage, ProviderId } from "@/lib/types";

export interface ModelRoute {
  provider: ProviderId;
  model: string;
}

export interface StageRouteConfig {
  primary: ModelRoute;
  fallback: ModelRoute;
  openRouterFallback: ModelRoute;
  routingLogic: {
    costThresholdUsd: number;
    latencyThresholdMs: number;
    overrideEnvFlag: string;
  };
}

export const routingConfig: Record<PipelineStage | "repair", StageRouteConfig> = {
  intent: {
    primary: { provider: "groq", model: "llama-3.1-8b-instant" },
    fallback: { provider: "openai", model: "gpt-4o-mini" },
    openRouterFallback: { provider: "openrouter", model: "meta-llama/llama-3.1-8b-instruct" },
    routingLogic: {
      costThresholdUsd: 0.01,
      latencyThresholdMs: 2000,
      overrideEnvFlag: "ONEATLAS_INTENT_MODEL"
    }
  },
  schema: {
    primary: { provider: "openai", model: "gpt-4o" },
    fallback: { provider: "anthropic", model: "claude-3-5-sonnet-latest" },
    openRouterFallback: { provider: "openrouter", model: "openai/gpt-4o" },
    routingLogic: {
      costThresholdUsd: 0.08,
      latencyThresholdMs: 8000,
      overrideEnvFlag: "ONEATLAS_SCHEMA_MODEL"
    }
  },
  appSpec: {
    primary: { provider: "anthropic", model: "claude-3-5-sonnet-latest" },
    fallback: { provider: "gemini", model: "gemini-1.5-pro" },
    openRouterFallback: { provider: "openrouter", model: "anthropic/claude-3.5-sonnet" },
    routingLogic: {
      costThresholdUsd: 0.1,
      latencyThresholdMs: 9000,
      overrideEnvFlag: "ONEATLAS_APPSPEC_MODEL"
    }
  },
  repair: {
    primary: { provider: "openai", model: "gpt-4o-mini" },
    fallback: { provider: "deepseek", model: "deepseek-chat" },
    openRouterFallback: { provider: "openrouter", model: "openai/gpt-4o-mini" },
    routingLogic: {
      costThresholdUsd: 0.02,
      latencyThresholdMs: 4000,
      overrideEnvFlag: "ONEATLAS_REPAIR_MODEL"
    }
  }
};

export function getConfiguredRoute(stage: PipelineStage | "repair") {
  const route = routingConfig[stage];
  const override = process.env[route.routingLogic.overrideEnvFlag];
  if (!override) {
    return route.primary;
  }

  const [provider, model] = override.split(":");
  if (!provider || !model) {
    return route.primary;
  }

  return { provider: provider as ProviderId, model };
}
