import { z } from "zod";

export const PipelineStageSchema = z.enum(["intent", "schema", "appSpec"]);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export const ProviderIdSchema = z.enum([
  "openai",
  "anthropic",
  "groq",
  "gemini",
  "google_ai",
  "deepseek",
  "openrouter",
  "mistral",
  "local"
]);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const AppTypeSchema = z.enum([
  "crm",
  "project_management",
  "ecommerce",
  "hr_tool",
  "inventory",
  "content_platform",
  "analytics",
  "custom"
]);
export type AppType = z.infer<typeof AppTypeSchema>;

export const AppIntentSchema = z.object({
  appName: z.string().min(1),
  appType: AppTypeSchema,
  features: z.array(z.string().min(1)),
  entities: z.array(z.string().min(1)),
  integrations_requested: z.array(z.string().min(1)),
  assumptions: z.array(z.string().min(1)),
  clarificationRequired: z.boolean().optional(),
  clarificationQuestion: z.string().min(1).optional()
});
export type AppIntent = z.infer<typeof AppIntentSchema>;

export const FieldTypeSchema = z.enum([
  "uuid",
  "string",
  "text",
  "number",
  "boolean",
  "date",
  "datetime",
  "enum",
  "json",
  "currency"
]);
export type FieldType = z.infer<typeof FieldTypeSchema>;

export const EntityFieldSchema = z.object({
  name: z.string().min(1),
  type: FieldTypeSchema,
  nullable: z.boolean(),
  isRelation: z.boolean(),
  isPrimary: z.boolean(),
  isUnique: z.boolean()
});
export type EntityField = z.infer<typeof EntityFieldSchema>;

export const RelationTypeSchema = z.enum(["hasMany", "belongsTo", "hasOne"]);
export type RelationType = z.infer<typeof RelationTypeSchema>;

export const EntityRelationSchema = z.object({
  type: RelationTypeSchema,
  target: z.string().min(1),
  foreignKey: z.string().min(1),
  onDelete: z.enum(["cascade", "restrict", "setNull"])
});
export type EntityRelation = z.infer<typeof EntityRelationSchema>;

export const EntitySchemaSchema = z.object({
  name: z.string().min(1),
  tableName: z.string().regex(/^[a-z][a-z0-9_]*$/),
  fields: z.array(EntityFieldSchema),
  relations: z.array(EntityRelationSchema)
});
export type EntitySchema = z.infer<typeof EntitySchemaSchema>;

export const DataSchemaSchema = z.object({
  entities: z.array(EntitySchemaSchema).min(1)
});
export type DataSchema = z.infer<typeof DataSchemaSchema>;

export const PageLayoutSchema = z.enum([
  "list",
  "detail",
  "dashboard",
  "settings"
]);
export type PageLayout = z.infer<typeof PageLayoutSchema>;

export const ComponentTypeSchema = z.enum(["table", "form", "chart", "card"]);
export type ComponentType = z.infer<typeof ComponentTypeSchema>;

export const AppPageSchema = z.object({
  name: z.string().min(1),
  route: z.string().startsWith("/"),
  layout: PageLayoutSchema,
  boundEntity: z.string().min(1),
  components: z.array(ComponentTypeSchema).min(1)
});
export type AppPage = z.infer<typeof AppPageSchema>;

export const ApiEndpointSchema = z.object({
  path: z.string().startsWith("/"),
  method: z.enum(["GET", "POST", "PATCH", "DELETE"]),
  handler: z.string().min(1),
  boundEntity: z.string().min(1),
  authRequired: z.boolean(),
  rateLimited: z.boolean()
});
export type ApiEndpoint = z.infer<typeof ApiEndpointSchema>;

export const RoleDefinitionSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1)
});
export type RoleDefinition = z.infer<typeof RoleDefinitionSchema>;

export const EntityPermissionSchema = z.object({
  read: z.boolean(),
  write: z.boolean(),
  delete: z.boolean()
});
export type EntityPermission = z.infer<typeof EntityPermissionSchema>;

export const AuthRulesSchema = z.object({
  roles: z.array(RoleDefinitionSchema).min(1),
  permissionMatrix: z.record(z.string(), z.record(z.string(), EntityPermissionSchema))
});
export type AuthRules = z.infer<typeof AuthRulesSchema>;

export const IntegrationTriggerEventSchema = z.enum([
  "created",
  "updated",
  "deleted",
  "status_changed"
]);
export type IntegrationTriggerEvent = z.infer<typeof IntegrationTriggerEventSchema>;

export const WorkflowTriggerSchema = z.object({
  entity: z.string().min(1),
  event: IntegrationTriggerEventSchema,
  condition: z.string().optional()
});
export type WorkflowTrigger = z.infer<typeof WorkflowTriggerSchema>;

export const IntegrationHookSchema = z.object({
  id: z.string().min(1),
  integration: z.string().min(1),
  action: z.string().min(1),
  trigger: WorkflowTriggerSchema,
  description: z.string().min(1),
  payloadSchema: z.record(z.string(), z.string())
});
export type IntegrationHook = z.infer<typeof IntegrationHookSchema>;

export const WorkflowStubSchema = z.object({
  name: z.string().min(1),
  trigger: WorkflowTriggerSchema,
  integration: z.string().min(1),
  action: z.string().min(1),
  payload: z.record(z.string(), z.string())
});
export type WorkflowStub = z.infer<typeof WorkflowStubSchema>;

export const AppSpecSchema = z.object({
  pages: z.array(AppPageSchema).min(1),
  apiEndpoints: z.array(ApiEndpointSchema).min(1),
  authRules: AuthRulesSchema,
  integrationHooks: z.array(IntegrationHookSchema),
  workflowStubs: z.array(WorkflowStubSchema)
});
export type AppSpec = z.infer<typeof AppSpecSchema>;

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  stage: PipelineStage;
  code: string;
  path: string;
  message: string;
  severity: ValidationSeverity;
  details?: Record<string, string | number | boolean>;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

export type RepairStrategy =
  | "structural_repair"
  | "field_repair"
  | "consistency_repair";

export interface RepairLogEntry {
  id: string;
  stage: PipelineStage;
  strategy: RepairStrategy;
  errorInput: ValidationIssue[];
  outcome: "repaired" | "escalated" | "failed";
  message: string;
  timestamp: string;
}

export interface CostLineItem {
  stage: PipelineStage | "repair";
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
}

export interface StageLatency {
  stage: PipelineStage;
  ms: number;
}

export interface PipelineRunResult {
  intent: AppIntent;
  schema: DataSchema;
  appSpec: AppSpec;
  repairLog: RepairLogEntry[];
  costBreakdown: CostLineItem[];
  latency: StageLatency[];
}

export interface ActionDescriptor {
  id: string;
  description: string;
  inputSchema: Record<string, string>;
  outputSchema: Record<string, string>;
}

export interface TriggerDescriptor {
  id: string;
  description: string;
  events: IntegrationTriggerEvent[];
}

export interface IntegrationDefinition {
  id: string;
  displayName: string;
  authType: "oauth2" | "api_key" | "webhook_secret" | "none";
  implemented: boolean;
  implementationNote: string;
  triggers: TriggerDescriptor[];
  actions: ActionDescriptor[];
}

export interface StageEvent {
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
