import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PipelineStageError,
  runGenerationPipeline
} from "../lib/pipeline";
import type { PipelineStage, RepairStrategy } from "../lib/types";

interface EvaluationPrompt {
  id: number;
  prompt: string;
  expectedIntegrations: string[];
}

interface EvaluationResult {
  id: number;
  prompt: string;
  success: boolean;
  failedStage: PipelineStage | null;
  repairStages: PipelineStage[];
  repairStrategiesUsed: RepairStrategy[];
  retryCount: number;
  latencyMs: number;
  estimatedTokenCostUsd: number;
  integrationsDetected: string[];
  integrationsCorrectlyDetected: boolean;
  validationIssueCodes: string[];
}

const prompts: EvaluationPrompt[] = [
  {
    id: 1,
    prompt:
      "Build a CRM for a real estate agency. Agents manage leads, properties, and deals. Admin sees analytics. WhatsApp notifications when a deal closes.",
    expectedIntegrations: ["whatsapp"]
  },
  {
    id: 2,
    prompt:
      "Task manager for an engineering team. Tasks have due dates, assignees, priorities, and status. Team lead gets a Slack message when a task is overdue.",
    expectedIntegrations: ["slack"]
  },
  {
    id: 3,
    prompt:
      "Inventory system for a warehouse. Products, stock movements, suppliers. Low stock triggers an email alert.",
    expectedIntegrations: ["gmail"]
  },
  {
    id: 4,
    prompt:
      "HR tool for a 50-person company. Track employees, leave requests, and performance reviews. Notify manager on Slack when leave is approved.",
    expectedIntegrations: ["slack"]
  },
  {
    id: 5,
    prompt:
      "E-commerce backend. Products, orders, customers, payments via Stripe. Order confirmation sent via Gmail.",
    expectedIntegrations: ["stripe", "gmail"]
  },
  {
    id: 6,
    prompt:
      "Event management platform. Organizers create events, attendees register, QR check-in at the door. Confirmation via WhatsApp.",
    expectedIntegrations: ["whatsapp"]
  },
  {
    id: 7,
    prompt:
      "Project tracker. Projects, milestones, tasks. Sync tasks to Jira. Update a Google Sheet with weekly progress.",
    expectedIntegrations: ["jira", "google_sheets"]
  },
  {
    id: 8,
    prompt: "An app.",
    expectedIntegrations: []
  },
  {
    id: 9,
    prompt: "Build something like Notion for doctors.",
    expectedIntegrations: []
  },
  {
    id: 10,
    prompt:
      "A platform with login, payments, roles, real-time chat, file uploads, native mobile, analytics, and a marketplace.",
    expectedIntegrations: ["stripe"]
  },
  {
    id: 11,
    prompt: "A CRM but also a project manager but also an invoicing tool.",
    expectedIntegrations: []
  },
  {
    id: 12,
    prompt: "Task manager, but make it smart.",
    expectedIntegrations: []
  }
];

function sameSet(left: string[], right: string[]) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return leftSet.size === rightSet.size && [...leftSet].every((item) => rightSet.has(item));
}

function countBy<T extends string>(values: T[]) {
  const counts: Record<string, number> = {};
  for (const value of values) {
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

function topKey(counts: Record<string, number>, fallback: string) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return entries[0]?.[0] ?? fallback;
}

function buildSummary(results: EvaluationResult[]) {
  const successCount = results.filter((result) => result.success).length;
  const successRate = Math.round((successCount / results.length) * 100);
  const failedStages = results
    .map((result) => result.failedStage)
    .filter((stage): stage is PipelineStage => Boolean(stage));
  const issueCodes = results.flatMap((result) => result.validationIssueCodes);
  const strategies = results.flatMap((result) => result.repairStrategiesUsed);
  const repairStages = results.flatMap((result) => result.repairStages);
  const totalCost = results.reduce((sum, result) => sum + result.estimatedTokenCostUsd, 0);
  const commonFailure = issueCodes.length > 0 ? topKey(countBy(issueCodes), "none") : "none";
  const weakestStage =
    failedStages.length > 0
      ? topKey(countBy(failedStages), "none")
      : repairStages.length > 0
        ? topKey(countBy(repairStages), "none")
        : "none observed in local run";
  const mostCommonRepair = strategies.length > 0 ? topKey(countBy(strategies), "none") : "none";

  return [
    `Success rate: ${successCount}/${results.length} (${successRate}%).`,
    `Most common failure type: ${commonFailure}.`,
    `Weakest stage: ${weakestStage}.`,
    `Repair strategy most often used: ${mostCommonRepair}.`,
    `Total estimated token cost: $${totalCost.toFixed(6)} in local mode.`,
    "Next fix: add persisted job storage plus queue-backed SSE replay so the same behavior survives server restarts and serverless deployments."
  ].join(" ");
}

async function evaluateOne(item: EvaluationPrompt): Promise<EvaluationResult> {
  try {
    const result = await runGenerationPipeline(item.prompt);
    const integrationsDetected = result.intent.integrations_requested;
    const strategies = result.repairLog.map((entry) => entry.strategy);
    return {
      id: item.id,
      prompt: item.prompt,
      success: true,
      failedStage: null,
      repairStages: result.repairLog.map((entry) => entry.stage),
      repairStrategiesUsed: strategies,
      retryCount: result.repairLog.filter((entry) => entry.outcome !== "repaired").length,
      latencyMs: result.latency.reduce((sum, entry) => sum + entry.ms, 0),
      estimatedTokenCostUsd: result.costBreakdown.reduce(
        (sum, entry) => sum + entry.estimatedUsd,
        0
      ),
      integrationsDetected,
      integrationsCorrectlyDetected: sameSet(
        integrationsDetected,
        item.expectedIntegrations
      ),
      validationIssueCodes: []
    };
  } catch (error) {
    const stageError = error instanceof PipelineStageError ? error : undefined;
    return {
      id: item.id,
      prompt: item.prompt,
      success: false,
      failedStage: stageError?.stage ?? null,
      repairStages: stageError?.repairLog.map((entry) => entry.stage) ?? [],
      repairStrategiesUsed: stageError?.repairLog.map((entry) => entry.strategy) ?? [],
      retryCount: stageError?.repairLog.length ?? 0,
      latencyMs: 0,
      estimatedTokenCostUsd: 0,
      integrationsDetected: [],
      integrationsCorrectlyDetected: item.expectedIntegrations.length === 0,
      validationIssueCodes: stageError?.issues.map((issue) => issue.code) ?? [
        "unhandled_exception"
      ]
    };
  }
}

async function main() {
  const results: EvaluationResult[] = [];

  for (const prompt of prompts) {
    results.push(await evaluateOne(prompt));
  }

  const summary = buildSummary(results);
  const payload = {
    generatedAt: new Date().toISOString(),
    mode: process.env.AI_PROVIDER_MODE ?? "local",
    summary,
    results
  };

  const outputDir = join(process.cwd(), "evaluation");
  await mkdir(outputDir, { recursive: true });
  await writeFile(
    join(outputDir, "evaluation-log.json"),
    `${JSON.stringify(payload, null, 2)}\n`,
    "utf8"
  );
  console.log(summary);
}

void main();
