import { generateWithGateway, type ChatMessage } from "@/lib/ai/providers";
import {
  draftIntentFromPrompt,
  generateAppSpec,
  generateSchemaFromIntent
} from "@/lib/local-generator";
import { repairStageOutput } from "@/lib/repair";
import {
  AppIntentSchema,
  AppSpecSchema,
  DataSchemaSchema,
  type AppIntent,
  type AppSpec,
  type CostLineItem,
  type DataSchema,
  type PipelineRunResult,
  type PipelineStage,
  type RepairLogEntry,
  type StageLatency,
  type ValidationIssue
} from "@/lib/types";
import { validateStage } from "@/lib/validation";

export interface PipelineHooks {
  onStageStart?: (stage: PipelineStage) => void | Promise<void>;
  onStageComplete?: (
    stage: PipelineStage,
    output: unknown,
    meta: {
      latencyMs: number;
      cost: CostLineItem;
      repairLog: RepairLogEntry[];
      validationIssues: ValidationIssue[];
    }
  ) => void | Promise<void>;
  onStageFailed?: (
    stage: PipelineStage,
    issues: ValidationIssue[],
    repairLog: RepairLogEntry[]
  ) => void | Promise<void>;
}

export class PipelineStageError extends Error {
  readonly stage: PipelineStage;
  readonly issues: ValidationIssue[];
  readonly repairLog: RepairLogEntry[];

  constructor(stage: PipelineStage, issues: ValidationIssue[], repairLog: RepairLogEntry[]) {
    super(`${stage} failed validation.`);
    this.name = "PipelineStageError";
    this.stage = stage;
    this.issues = issues;
    this.repairLog = repairLog;
  }
}

function stageInstructions(stage: PipelineStage) {
  const common =
    "Return only machine-readable JSON. Do not include markdown, prose, or code fences.";

  if (stage === "intent") {
    return `${common} Extract AppIntent with appName, appType, features, entities, integrations_requested, and assumptions.`;
  }

  if (stage === "schema") {
    return `${common} Convert AppIntent to DataSchema. Every entity must include tenantId and bidirectional relations.`;
  }

  return `${common} Convert DataSchema to AppSpec with pages, API endpoints, authRules, integrationHooks, and workflowStubs.`;
}

function messagesForStage(
  stage: PipelineStage,
  prompt: string,
  context: { intent?: AppIntent; schema?: DataSchema }
): ChatMessage[] {
  if (stage === "intent") {
    return [
      { role: "system", content: stageInstructions(stage) },
      { role: "user", content: prompt }
    ];
  }

  if (stage === "schema") {
    return [
      { role: "system", content: stageInstructions(stage) },
      { role: "user", content: JSON.stringify(context.intent) }
    ];
  }

  return [
    { role: "system", content: stageInstructions(stage) },
    {
      role: "user",
      content: JSON.stringify({ intent: context.intent, schema: context.schema })
    }
  ];
}

async function executeStage(
  stage: PipelineStage,
  prompt: string,
  context: { intent?: AppIntent; schema?: DataSchema },
  localFactory: () => unknown,
  hooks: PipelineHooks,
  aggregateRepairLog: RepairLogEntry[],
  aggregateCost: CostLineItem[],
  aggregateLatency: StageLatency[]
) {
  await hooks.onStageStart?.(stage);
  const startedAt = performance.now();
  const providerResult = await generateWithGateway(
    stage,
    messagesForStage(stage, prompt, context),
    localFactory
  );
  aggregateCost.push(providerResult.cost);

  let validation = validateStage(stage, providerResult.output, {
    schema: context.schema
  });
  let output = providerResult.output;
  let stageRepairLog: RepairLogEntry[] = [];

  if (!validation.valid) {
    const repair = repairStageOutput(stage, providerResult.output, validation.issues, {
      prompt,
      intent: context.intent,
      schema: context.schema
    });
    output = repair.output;
    stageRepairLog = repair.log;
    aggregateRepairLog.push(...repair.log);
    validation = validateStage(stage, output, { schema: context.schema });
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  aggregateLatency.push({ stage, ms: latencyMs });

  if (!validation.valid) {
    await hooks.onStageFailed?.(stage, validation.issues, stageRepairLog);
    throw new PipelineStageError(stage, validation.issues, stageRepairLog);
  }

  await hooks.onStageComplete?.(stage, output, {
    latencyMs,
    cost: providerResult.cost,
    repairLog: stageRepairLog,
    validationIssues: []
  });

  return output;
}

export async function runGenerationPipeline(
  prompt: string,
  hooks: PipelineHooks = {}
): Promise<PipelineRunResult> {
  const repairLog: RepairLogEntry[] = [];
  const costBreakdown: CostLineItem[] = [];
  const latency: StageLatency[] = [];

  const rawIntent = await executeStage(
    "intent",
    prompt,
    {},
    () => draftIntentFromPrompt(prompt),
    hooks,
    repairLog,
    costBreakdown,
    latency
  );
  const intent = AppIntentSchema.parse(rawIntent);

  const rawSchema = await executeStage(
    "schema",
    prompt,
    { intent },
    () => generateSchemaFromIntent(intent),
    hooks,
    repairLog,
    costBreakdown,
    latency
  );
  const schema = DataSchemaSchema.parse(rawSchema);

  const rawAppSpec = await executeStage(
    "appSpec",
    prompt,
    { intent, schema },
    () => generateAppSpec(schema, intent),
    hooks,
    repairLog,
    costBreakdown,
    latency
  );
  const appSpec = AppSpecSchema.parse(rawAppSpec);

  return {
    intent,
    schema,
    appSpec,
    repairLog,
    costBreakdown,
    latency
  };
}
