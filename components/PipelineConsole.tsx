"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Database,
  GitBranch,
  Loader2,
  Send,
  ShieldCheck,
  Wrench
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AppSpec,
  CostLineItem,
  DataSchema,
  IntegrationDefinition,
  PipelineRunResult,
  PipelineStage,
  RepairLogEntry,
  StageLatency,
  ValidationIssue
} from "@/lib/types";

type StageStatus = "idle" | "running" | "complete" | "failed";

interface StageViewState {
  stage: PipelineStage;
  status: StageStatus;
  latencyMs?: number;
}

interface JobStatusResponse {
  jobId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  appSpec?: AppSpec;
  schema?: DataSchema;
  repairLog: RepairLogEntry[];
  costBreakdown: CostLineItem[];
  latency: StageLatency[];
  error?: {
    stage?: PipelineStage;
    message: string;
    issues: ValidationIssue[];
  };
}

interface IntegrationResponse {
  integrations: IntegrationDefinition[];
  implementedCount: number;
  totalCount: number;
}

interface StageEventEnvelope {
  id: number;
  event:
    | "stage_start"
    | "stage_complete"
    | "stage_failed"
    | "generation_complete";
  stage?: PipelineStage;
  timestamp: string;
  data: Record<string, unknown>;
}

const stageOrder: PipelineStage[] = ["intent", "schema", "appSpec"];

const defaultPrompt =
  "Build a CRM for a real estate agency. Agents manage leads, properties, and deals. Admin sees analytics. WhatsApp notifications when a deal closes.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPipelineResult(value: unknown): value is PipelineRunResult {
  return isRecord(value) && isRecord(value.appSpec) && isRecord(value.schema);
}

function stageLabel(stage: PipelineStage) {
  return stage === "intent"
    ? "Intent extraction"
    : stage === "schema"
      ? "Schema generation"
      : "AppSpec generation";
}

function money(value: number) {
  return `$${value.toFixed(6)}`;
}

function statusIcon(status: StageStatus) {
  if (status === "running") {
    return <Loader2 className="h-4 w-4" aria-hidden />;
  }
  if (status === "complete") {
    return <CheckCircle2 className="h-4 w-4" aria-hidden />;
  }
  if (status === "failed") {
    return <AlertTriangle className="h-4 w-4" aria-hidden />;
  }
  return <Circle className="h-4 w-4" aria-hidden />;
}

function Panel({
  title,
  icon,
  children,
  className
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx("border-t border-line bg-white/70 p-4", className)}>
      <div className="mb-3 flex items-center gap-2">
        {icon}
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function ProgressPanel({ stages }: { stages: StageViewState[] }) {
  return (
    <Panel title="Stage Progress" icon={<GitBranch className="h-4 w-4" aria-hidden />}>
      <div className="grid gap-2">
        {stages.map((stage) => (
          <div
            key={stage.stage}
            className={clsx(
              "grid grid-cols-[20px_1fr_auto] items-center gap-2 rounded border px-3 py-2 text-sm",
              stage.status === "failed"
                ? "border-red-200 bg-red-50 text-danger"
                : stage.status === "complete"
                  ? "border-teal-200 bg-teal-50 text-teal-900"
                  : stage.status === "running"
                    ? "border-amber-200 bg-amber-50 text-warn"
                    : "border-line bg-white text-slate-500"
            )}
          >
            {statusIcon(stage.status)}
            <span className="font-medium">{stageLabel(stage.stage)}</span>
            <span className="font-mono text-xs">
              {stage.latencyMs ? `${stage.latencyMs} ms` : stage.status}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function CostPanel({ costs }: { costs: CostLineItem[] }) {
  const total = costs.reduce((sum, item) => sum + item.estimatedUsd, 0);

  return (
    <Panel title="Cost" icon={<ShieldCheck className="h-4 w-4" aria-hidden />}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="border-b border-line py-2 pr-3 font-medium">Stage</th>
              <th className="border-b border-line py-2 pr-3 font-medium">Provider</th>
              <th className="border-b border-line py-2 pr-3 font-medium">Model</th>
              <th className="border-b border-line py-2 pr-3 font-medium">Tokens</th>
              <th className="border-b border-line py-2 text-right font-medium">USD</th>
            </tr>
          </thead>
          <tbody>
            {costs.map((item, index) => (
              <tr key={`${item.stage}-${index}`}>
                <td className="border-b border-line/70 py-2 pr-3">{item.stage}</td>
                <td className="border-b border-line/70 py-2 pr-3">{item.provider}</td>
                <td className="border-b border-line/70 py-2 pr-3">{item.model}</td>
                <td className="border-b border-line/70 py-2 pr-3 font-mono">
                  {item.inputTokens + item.outputTokens}
                </td>
                <td className="border-b border-line/70 py-2 text-right font-mono">
                  {money(item.estimatedUsd)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-2 text-sm font-semibold" colSpan={4}>
                Total
              </td>
              <td className="pt-2 text-right font-mono text-sm font-semibold">
                {money(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}

function SchemaPanel({ schema }: { schema?: DataSchema }) {
  if (!schema) {
    return (
      <Panel title="Entities" icon={<Database className="h-4 w-4" aria-hidden />}>
        <p className="text-sm text-slate-500">Waiting for schema output.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Entities" icon={<Database className="h-4 w-4" aria-hidden />}>
      <div className="grid gap-3 md:grid-cols-2">
        {schema.entities.map((entity) => (
          <div key={entity.name} className="rounded border border-line bg-white p-3 shadow-subtle">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">{entity.name}</h3>
                <p className="font-mono text-xs text-slate-500">{entity.tableName}</p>
              </div>
              <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">
                {entity.relations.length} rel
              </span>
            </div>
            <div className="mt-3 grid gap-1 text-xs">
              {entity.fields.map((field) => (
                <div
                  key={field.name}
                  className="grid grid-cols-[1fr_auto] gap-2 border-t border-line/70 pt-1"
                >
                  <span className="truncate text-slate-700">{field.name}</span>
                  <span className="font-mono text-slate-500">{field.type}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function AppSpecPanel({ appSpec }: { appSpec?: AppSpec }) {
  if (!appSpec) {
    return (
      <Panel title="AppSpec Output">
        <p className="text-sm text-slate-500">Waiting for AppSpec output.</p>
      </Panel>
    );
  }

  return (
    <Panel title="AppSpec Output">
      <div className="grid gap-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="border-b border-line py-2 pr-3 font-medium">Page</th>
                <th className="border-b border-line py-2 pr-3 font-medium">Route</th>
                <th className="border-b border-line py-2 pr-3 font-medium">Layout</th>
                <th className="border-b border-line py-2 font-medium">Entity</th>
              </tr>
            </thead>
            <tbody>
              {appSpec.pages.map((page) => (
                <tr key={page.route}>
                  <td className="border-b border-line/70 py-2 pr-3 font-medium">{page.name}</td>
                  <td className="border-b border-line/70 py-2 pr-3 font-mono">{page.route}</td>
                  <td className="border-b border-line/70 py-2 pr-3">{page.layout}</td>
                  <td className="border-b border-line/70 py-2">{page.boundEntity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="border-b border-line py-2 pr-3 font-medium">Method</th>
                <th className="border-b border-line py-2 pr-3 font-medium">Path</th>
                <th className="border-b border-line py-2 pr-3 font-medium">Entity</th>
                <th className="border-b border-line py-2 font-medium">Handler</th>
              </tr>
            </thead>
            <tbody>
              {appSpec.apiEndpoints.map((endpoint, index) => (
                <tr key={`${endpoint.method}-${endpoint.path}-${index}`}>
                  <td className="border-b border-line/70 py-2 pr-3 font-mono">
                    {endpoint.method}
                  </td>
                  <td className="border-b border-line/70 py-2 pr-3 font-mono">
                    {endpoint.path}
                  </td>
                  <td className="border-b border-line/70 py-2 pr-3">
                    {endpoint.boundEntity}
                  </td>
                  <td className="border-b border-line/70 py-2">{endpoint.handler}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {appSpec.workflowStubs.map((workflow) => (
            <div
              key={`${workflow.integration}-${workflow.name}`}
              className="rounded border border-line bg-white p-3 shadow-subtle"
            >
              <h3 className="text-sm font-semibold text-ink">{workflow.name}</h3>
              <p className="mt-1 text-xs text-slate-600">
                {workflow.trigger.entity} / {workflow.trigger.event} / {workflow.integration}.
                {workflow.action}
              </p>
              {workflow.trigger.condition ? (
                <p className="mt-2 text-xs text-slate-500">{workflow.trigger.condition}</p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function ErrorPanel({
  issues,
  repairLog
}: {
  issues: ValidationIssue[];
  repairLog: RepairLogEntry[];
}) {
  return (
    <Panel title="Errors And Repair" icon={<Wrench className="h-4 w-4" aria-hidden />}>
      {issues.length === 0 && repairLog.length === 0 ? (
        <p className="text-sm text-slate-500">No validation errors or repair attempts yet.</p>
      ) : null}

      {issues.length > 0 ? (
        <div className="mb-4 grid gap-2">
          {issues.map((issue, index) => (
            <div key={`${issue.code}-${index}`} className="rounded border border-red-200 bg-red-50 p-3">
              <p className="text-sm font-semibold text-danger">{issue.code}</p>
              <p className="mt-1 text-xs text-red-900">{issue.message}</p>
              <p className="mt-1 font-mono text-xs text-red-700">{issue.path}</p>
            </div>
          ))}
        </div>
      ) : null}

      {repairLog.length > 0 ? (
        <div className="grid gap-2">
          {repairLog.map((entry) => (
            <div key={entry.id} className="rounded border border-line bg-white p-3 shadow-subtle">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{entry.strategy}</p>
                <span
                  className={clsx(
                    "rounded px-2 py-1 text-xs",
                    entry.outcome === "repaired"
                      ? "bg-teal-50 text-teal-800"
                      : entry.outcome === "failed"
                        ? "bg-red-50 text-danger"
                        : "bg-amber-50 text-warn"
                  )}
                >
                  {entry.outcome}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{entry.message}</p>
            </div>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

function IntegrationPanel({ integrations }: { integrations: IntegrationDefinition[] }) {
  return (
    <Panel title="Integration Registry">
      <div className="grid gap-2">
        {integrations.map((integration) => (
          <div key={integration.id} className="rounded border border-line bg-white p-3 shadow-subtle">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">{integration.displayName}</h3>
                <p className="font-mono text-xs text-slate-500">{integration.id}</p>
              </div>
              <span
                className={clsx(
                  "rounded px-2 py-1 text-xs",
                  integration.implemented
                    ? "bg-teal-50 text-teal-800"
                    : "bg-slate-100 text-slate-600"
                )}
              >
                {integration.implemented ? "implemented" : "stubbed"}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600">{integration.implementationNote}</p>
            <p className="mt-2 text-xs text-slate-500">
              {integration.actions.length} actions / {integration.triggers.length} triggers
            </p>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function PipelineConsole() {
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [jobId, setJobId] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stages, setStages] = useState<StageViewState[]>(
    stageOrder.map((stage) => ({ stage, status: "idle" }))
  );
  const [schema, setSchema] = useState<DataSchema>();
  const [appSpec, setAppSpec] = useState<AppSpec>();
  const [costs, setCosts] = useState<CostLineItem[]>([]);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [repairLog, setRepairLog] = useState<RepairLogEntry[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationDefinition[]>([]);
  const [notice, setNotice] = useState<string>();
  const eventSourceRef = useRef<EventSource | null>(null);

  const completedCount = useMemo(
    () => stages.filter((stage) => stage.status === "complete").length,
    [stages]
  );

  useEffect(() => {
    fetch("/api/integrations")
      .then((response) => response.json() as Promise<IntegrationResponse>)
      .then((data) => setIntegrations(data.integrations))
      .catch(() => setIntegrations([]));

    return () => eventSourceRef.current?.close();
  }, []);

  function updateStage(stage: PipelineStage, patch: Partial<StageViewState>) {
    setStages((current) =>
      current.map((item) => (item.stage === stage ? { ...item, ...patch } : item))
    );
  }

  function consumeStageEvent(event: MessageEvent<string>) {
    const parsed = JSON.parse(event.data) as StageEventEnvelope;

    if (parsed.event === "stage_start" && parsed.stage) {
      updateStage(parsed.stage, { status: "running" });
    }

    if (parsed.event === "stage_complete" && parsed.stage) {
      const latency = Number(parsed.data.latencyMs);
      updateStage(parsed.stage, {
        status: "complete",
        latencyMs: Number.isFinite(latency) ? latency : undefined
      });

      if (Array.isArray(parsed.data.repairLog)) {
        setRepairLog((current) => [...current, ...(parsed.data.repairLog as RepairLogEntry[])]);
      }
      if (isRecord(parsed.data.cost)) {
        setCosts((current) => [...current, parsed.data.cost as CostLineItem]);
      }
      if (parsed.stage === "schema" && isRecord(parsed.data.partialOutput)) {
        setSchema(parsed.data.partialOutput as DataSchema);
      }
      if (parsed.stage === "appSpec" && isRecord(parsed.data.partialOutput)) {
        setAppSpec(parsed.data.partialOutput as AppSpec);
      }
    }

    if (parsed.event === "stage_failed" && parsed.stage) {
      updateStage(parsed.stage, { status: "failed" });
      if (Array.isArray(parsed.data.issues)) {
        setIssues(parsed.data.issues as ValidationIssue[]);
      }
      if (Array.isArray(parsed.data.repairLog)) {
        setRepairLog((current) => [...current, ...(parsed.data.repairLog as RepairLogEntry[])]);
      }
    }

    if (parsed.event === "generation_complete") {
      setIsSubmitting(false);
      eventSourceRef.current?.close();

      if (parsed.data.status === "succeeded" && isPipelineResult(parsed.data.result)) {
        setSchema(parsed.data.result.schema);
        setAppSpec(parsed.data.result.appSpec);
        setRepairLog(parsed.data.result.repairLog);
        setCosts(parsed.data.result.costBreakdown);
        setNotice("Generation complete.");
      } else if (isRecord(parsed.data.error)) {
        setNotice(String(parsed.data.error.message ?? "Generation failed."));
      }
    }
  }

  async function submitPrompt() {
    eventSourceRef.current?.close();
    setIsSubmitting(true);
    setJobId(undefined);
    setSchema(undefined);
    setAppSpec(undefined);
    setCosts([]);
    setIssues([]);
    setRepairLog([]);
    setNotice(undefined);
    setStages(stageOrder.map((stage) => ({ stage, status: "idle" })));

    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt })
    });

    if (!response.ok) {
      setIsSubmitting(false);
      setNotice("Generation request failed.");
      return;
    }

    const body = (await response.json()) as { jobId: string };
    setJobId(body.jobId);

    const source = new EventSource(`/api/generate/${body.jobId}/stream`);
    const eventHandler = (event: Event) => consumeStageEvent(event as MessageEvent<string>);
    eventSourceRef.current = source;
    source.addEventListener("stage_start", eventHandler);
    source.addEventListener("stage_complete", eventHandler);
    source.addEventListener("stage_failed", eventHandler);
    source.addEventListener("generation_complete", eventHandler);
    source.onerror = () => {
      source.close();
      setIsSubmitting(false);
      setNotice("SSE connection closed.");
    };
  }

  async function refreshStatus() {
    if (!jobId) {
      return;
    }

    const response = await fetch(`/api/generate/${jobId}`);
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as JobStatusResponse;
    setSchema(data.schema);
    setAppSpec(data.appSpec);
    setCosts(data.costBreakdown);
    setRepairLog(data.repairLog);
    setIssues(data.error?.issues ?? []);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1480px] px-4 py-4 text-ink md:px-6">
      <div className="grid gap-4 lg:grid-cols-[390px_1fr]">
        <aside className="grid content-start gap-4">
          <section className="border border-line bg-white p-4 shadow-subtle">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h1 className="text-lg font-semibold text-ink">AppSpec Pipeline</h1>
              {jobId ? (
                <button
                  type="button"
                  onClick={refreshStatus}
                  className="inline-flex h-9 items-center gap-2 rounded border border-line bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden />
                  Status
                </button>
              ) : null}
            </div>

            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Prompt
            </label>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={8}
              className="min-h-[190px] w-full resize-y rounded border border-line bg-white p-3 text-sm leading-6 outline-none focus:border-accent focus:ring-2 focus:ring-teal-100"
            />
            <button
              type="button"
              onClick={submitPrompt}
              disabled={isSubmitting || prompt.trim().length === 0}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded bg-accent px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Send className="h-4 w-4" aria-hidden />
              {isSubmitting ? "Generating" : "Generate"}
            </button>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-line bg-panel p-2">
                <p className="text-slate-500">Job</p>
                <p className="truncate font-mono text-slate-800">{jobId ?? "none"}</p>
              </div>
              <div className="rounded border border-line bg-panel p-2">
                <p className="text-slate-500">Stages</p>
                <p className="font-mono text-slate-800">{completedCount} / 3</p>
              </div>
            </div>

            {notice ? <p className="mt-3 text-sm text-slate-600">{notice}</p> : null}
          </section>

          <ProgressPanel stages={stages} />
          <CostPanel costs={costs} />
          <ErrorPanel issues={issues} repairLog={repairLog} />
        </aside>

        <div className="grid content-start gap-4">
          <SchemaPanel schema={schema} />
          <AppSpecPanel appSpec={appSpec} />
          <IntegrationPanel integrations={integrations} />
        </div>
      </div>
    </main>
  );
}
