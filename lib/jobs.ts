import {
  PipelineStageError,
  runGenerationPipeline
} from "@/lib/pipeline";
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
  type StageEvent,
  type StageLatency,
  type ValidationIssue
} from "@/lib/types";
import { validateStage } from "@/lib/validation";

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

interface StageOutputs {
  intent?: unknown;
  schema?: unknown;
  appSpec?: unknown;
}

export interface GenerationJob {
  id: string;
  prompt: string;
  status: JobStatus;
  events: StageEvent[];
  result?: PipelineRunResult;
  error?: {
    stage?: PipelineStage;
    message: string;
    issues: ValidationIssue[];
  };
  stageOutputs: StageOutputs;
  repairLog: RepairLogEntry[];
  costBreakdown: CostLineItem[];
  latency: StageLatency[];
  createdAt: string;
  updatedAt: string;
}

type Subscriber = (event: StageEvent) => void;

interface JobStore {
  jobs: Map<string, GenerationJob>;
  subscribers: Map<string, Set<Subscriber>>;
}

const globalJobs = globalThis as typeof globalThis & {
  __oneAtlasJobStore?: JobStore;
};

function store() {
  if (!globalJobs.__oneAtlasJobStore) {
    globalJobs.__oneAtlasJobStore = {
      jobs: new Map<string, GenerationJob>(),
      subscribers: new Map<string, Set<Subscriber>>()
    };
  }

  return globalJobs.__oneAtlasJobStore;
}

function randomId() {
  return `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function now() {
  return new Date().toISOString();
}

function emit(job: GenerationJob, event: StageEvent["event"], data: StageEvent["data"], stage?: PipelineStage) {
  const stageEvent: StageEvent = {
    id: job.events.length + 1,
    event,
    stage,
    timestamp: now(),
    data
  };

  job.events.push(stageEvent);
  job.updatedAt = stageEvent.timestamp;
  const subscribers = store().subscribers.get(job.id);
  subscribers?.forEach((subscriber) => subscriber(stageEvent));
}

async function runJob(job: GenerationJob) {
  job.status = "running";
  job.updatedAt = now();

  try {
    const result = await runGenerationPipeline(job.prompt, {
      onStageStart(stage) {
        emit(job, "stage_start", { status: "running", stage }, stage);
      },
      onStageComplete(stage, output, meta) {
        job.stageOutputs[stage] = output;
        job.repairLog.push(...meta.repairLog);
        job.costBreakdown.push(meta.cost);
        job.latency.push({ stage, ms: meta.latencyMs });
        emit(
          job,
          "stage_complete",
          {
            status: "complete",
            stage,
            latencyMs: meta.latencyMs,
            cost: meta.cost,
            repairLog: meta.repairLog,
            partialOutput: output
          },
          stage
        );
      },
      onStageFailed(stage, issues, repairLog) {
        job.repairLog.push(...repairLog);
        emit(
          job,
          "stage_failed",
          {
            status: "failed",
            stage,
            issues,
            repairLog
          },
          stage
        );
      }
    });

    job.status = "succeeded";
    job.result = result;
    job.repairLog = result.repairLog;
    job.costBreakdown = result.costBreakdown;
    job.latency = result.latency;
    emit(job, "generation_complete", { status: "succeeded", result });
  } catch (error) {
    const stageError = error instanceof PipelineStageError ? error : undefined;
    job.status = "failed";
    job.error = {
      stage: stageError?.stage,
      message: error instanceof Error ? error.message : "Unknown generation failure.",
      issues: stageError?.issues ?? []
    };
    emit(job, "generation_complete", { status: "failed", error: job.error }, stageError?.stage);
  }
}

export function createGenerationJob(prompt: string) {
  const id = randomId();
  const job: GenerationJob = {
    id,
    prompt,
    status: "queued",
    events: [],
    stageOutputs: {},
    repairLog: [],
    costBreakdown: [],
    latency: [],
    createdAt: now(),
    updatedAt: now()
  };

  store().jobs.set(id, job);
  setTimeout(() => {
    void runJob(job);
  }, 0);

  return job;
}

export function getGenerationJob(jobId: string) {
  return store().jobs.get(jobId);
}

export function subscribeToJob(jobId: string, subscriber: Subscriber) {
  const jobStore = store();
  const existing = jobStore.subscribers.get(jobId) ?? new Set<Subscriber>();
  existing.add(subscriber);
  jobStore.subscribers.set(jobId, existing);

  return () => {
    const current = jobStore.subscribers.get(jobId);
    current?.delete(subscriber);
    if (current?.size === 0) {
      jobStore.subscribers.delete(jobId);
    }
  };
}

function parseKnownIntent(output: unknown): AppIntent | undefined {
  const parsed = AppIntentSchema.safeParse(output);
  return parsed.success ? parsed.data : undefined;
}

function parseKnownSchema(output: unknown): DataSchema | undefined {
  const parsed = DataSchemaSchema.safeParse(output);
  return parsed.success ? parsed.data : undefined;
}

function parseKnownAppSpec(output: unknown): AppSpec | undefined {
  const parsed = AppSpecSchema.safeParse(output);
  return parsed.success ? parsed.data : undefined;
}

export function repairJobStage(
  jobId: string,
  stage: PipelineStage,
  errorHint?: string,
  overrideOutput?: unknown
) {
  const job = getGenerationJob(jobId);
  if (!job) {
    return { ok: false as const, status: 404, message: "Job not found." };
  }

  const targetOutput = overrideOutput ?? job.stageOutputs[stage];
  if (targetOutput === undefined) {
    return {
      ok: false as const,
      status: 400,
      message: `No output is available for stage ${stage}.`
    };
  }

  const intent = parseKnownIntent(job.stageOutputs.intent);
  const schema = parseKnownSchema(job.stageOutputs.schema);
  const validation = validateStage(stage, targetOutput, { schema });
  const issues = validation.valid
    ? [
        {
          stage,
          code: "manual_repair_hint",
          path: "$",
          message: errorHint ?? "Manual repair requested for a currently valid output.",
          severity: "warning" as const
        }
      ]
    : validation.issues;

  const repair = repairStageOutput(stage, targetOutput, issues, {
    prompt: job.prompt,
    intent,
    schema
  });

  job.stageOutputs[stage] = repair.output;
  job.repairLog.push(...repair.log);

  if (stage === "appSpec") {
    const appSpec = parseKnownAppSpec(repair.output);
    if (appSpec && job.result) {
      job.result = { ...job.result, appSpec, repairLog: job.repairLog };
    }
  }

  emit(
    job,
    repair.issues.length === 0 ? "stage_complete" : "stage_failed",
    {
      status: repair.issues.length === 0 ? "complete" : "failed",
      stage,
      manualRepair: true,
      repairLog: repair.log,
      issues: repair.issues,
      partialOutput: repair.output
    },
    stage
  );

  return {
    ok: true as const,
    repaired: repair.issues.length === 0,
    output: repair.output,
    issues: repair.issues,
    repairLog: repair.log
  };
}

export function serializeJob(job: GenerationJob) {
  return {
    jobId: job.id,
    prompt: job.prompt,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    appSpec: job.result?.appSpec,
    intent: job.result?.intent ?? parseKnownIntent(job.stageOutputs.intent),
    schema: job.result?.schema ?? parseKnownSchema(job.stageOutputs.schema),
    error: job.error,
    repairLog: job.repairLog,
    costBreakdown: job.costBreakdown,
    latency: job.latency,
    events: job.events
  };
}
