import {
  getIntegration,
  normalizeIntegrationId
} from "@/lib/integrations";
import { generateAppSpec } from "@/lib/local-generator";
import {
  AppSpecSchema,
  AppTypeSchema,
  FieldTypeSchema,
  type ApiEndpoint,
  type AppIntent,
  type AppSpec,
  type DataSchema,
  type EntityField,
  type EntityRelation,
  type EntitySchema,
  type FieldType,
  type PipelineStage,
  type RepairLogEntry,
  type RepairStrategy,
  type ValidationIssue
} from "@/lib/types";
import { validateStage } from "@/lib/validation";

interface RepairContext {
  prompt?: string;
  intent?: AppIntent;
  schema?: DataSchema;
}

interface RepairResult {
  output: unknown;
  repaired: boolean;
  issues: ValidationIssue[];
  log: RepairLogEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function snakeCase(input: string) {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function pluralize(input: string) {
  const lower = input.toLowerCase();
  if (lower.endsWith("y") && !/[aeiou]y$/.test(lower)) {
    return `${input.slice(0, -1)}ies`;
  }
  if (lower.endsWith("s")) {
    return `${input}es`;
  }
  return `${input}s`;
}

function tableNameFor(name: string) {
  return snakeCase(pluralize(name));
}

function arrayOfStrings(value: unknown, fallback: string[]) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : fallback;
}

function stringValue(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function booleanValue(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function fieldType(value: unknown): FieldType {
  const parsed = FieldTypeSchema.safeParse(value);
  return parsed.success ? parsed.data : "string";
}

function makeField(
  name: string,
  type: FieldType,
  options: { nullable?: boolean; relation?: boolean; primary?: boolean; unique?: boolean } = {}
): EntityField {
  return {
    name,
    type,
    nullable: options.nullable ?? false,
    isRelation: options.relation ?? false,
    isPrimary: options.primary ?? false,
    isUnique: options.unique ?? false
  };
}

function makeLog(
  stage: PipelineStage,
  strategy: RepairStrategy,
  errorInput: ValidationIssue[],
  outcome: RepairLogEntry["outcome"],
  message: string
): RepairLogEntry {
  return {
    id: `${stage}_${strategy}_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    stage,
    strategy,
    errorInput,
    outcome,
    message,
    timestamp: new Date().toISOString()
  };
}

function extractJsonObject(input: string) {
  const trimmed = input.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1)) as unknown;
  }

  return JSON.parse(candidate) as unknown;
}

function structuralRepair(stage: PipelineStage, output: unknown, context: RepairContext) {
  if (typeof output === "string") {
    try {
      return extractJsonObject(output);
    } catch {
      if (stage === "intent") {
        return {
          appName: "Recovered App",
          appType: "custom",
          features: ["record management"],
          entities: ["Record", "UserProfile"],
          integrations_requested: [],
          assumptions: [
            "Original model output was not parseable JSON; generated a minimal recoverable intent."
          ]
        };
      }

      if (stage === "schema") {
        return {
          entities: [
            {
              name: "Record",
              tableName: "records",
              fields: [
                makeField("id", "uuid", { primary: true, unique: true }),
                makeField("tenantId", "uuid"),
                makeField("name", "string")
              ],
              relations: []
            }
          ]
        };
      }

      return context.schema
        ? generateAppSpec(context.schema, context.intent ?? defaultIntent())
        : {
            pages: [],
            apiEndpoints: [],
            authRules: { roles: [], permissionMatrix: {} },
            integrationHooks: [],
            workflowStubs: []
          };
    }
  }

  return output;
}

function repairIntentFields(output: unknown): AppIntent {
  const record = isRecord(output) ? output : {};
  const appTypeCandidate = String(record.appType ?? "custom");
  const appType = AppTypeSchema.safeParse(appTypeCandidate).success
    ? appTypeCandidate
    : appTypeCandidate.includes("doctor") || appTypeCandidate.includes("note")
      ? "content_platform"
      : "custom";

  const features = arrayOfStrings(record.features, ["record management", "workflow automation"]);
  const entities = arrayOfStrings(record.entities, ["Record", "UserProfile"]);
  const assumptions = arrayOfStrings(record.assumptions, [
    "Missing intent fields were filled with conservative defaults."
  ]);

  return {
    appName: stringValue(record.appName, "Recovered App"),
    appType: appType as AppIntent["appType"],
    features: features.length > 0 ? features : ["record management"],
    entities: entities.length > 0 ? entities : ["Record", "UserProfile"],
    integrations_requested: arrayOfStrings(record.integrations_requested, []).map(
      normalizeIntegrationId
    ),
    assumptions:
      assumptions.length > 0
        ? assumptions
        : ["Missing intent fields were filled with conservative defaults."],
    ...(typeof record.clarificationRequired === "boolean"
      ? { clarificationRequired: record.clarificationRequired }
      : {}),
    ...(typeof record.clarificationQuestion === "string"
      ? { clarificationQuestion: record.clarificationQuestion }
      : {})
  };
}

function repairField(input: unknown, index: number): EntityField {
  const record = isRecord(input) ? input : {};
  return {
    name: stringValue(record.name, index === 0 ? "id" : `field${index}`),
    type: fieldType(record.type),
    nullable: booleanValue(record.nullable, false),
    isRelation: booleanValue(record.isRelation, false),
    isPrimary: booleanValue(record.isPrimary, false),
    isUnique: booleanValue(record.isUnique, false)
  };
}

function repairRelation(input: unknown): EntityRelation | undefined {
  const record = isRecord(input) ? input : {};
  const type = record.type;
  const onDelete = record.onDelete;
  const relationType =
    type === "hasMany" || type === "belongsTo" || type === "hasOne" ? type : undefined;
  const deleteRule =
    onDelete === "cascade" || onDelete === "restrict" || onDelete === "setNull"
      ? onDelete
      : "restrict";

  if (!relationType || typeof record.target !== "string") {
    return undefined;
  }

  return {
    type: relationType,
    target: record.target,
    foreignKey: stringValue(record.foreignKey, `${snakeCase(record.target)}Id`),
    onDelete: deleteRule
  };
}

function repairEntity(input: unknown, index: number): EntitySchema {
  const record = isRecord(input) ? input : {};
  const name = stringValue(record.name, `Record${index + 1}`);
  const fields = Array.isArray(record.fields)
    ? record.fields.map(repairField)
    : [makeField("name", "string")];
  const relations = Array.isArray(record.relations)
    ? record.relations.map(repairRelation).filter((item): item is EntityRelation => Boolean(item))
    : [];

  if (!fields.some((field) => field.name === "id")) {
    fields.unshift(makeField("id", "uuid", { primary: true, unique: true }));
  }

  if (!fields.some((field) => field.isPrimary)) {
    fields[0] = { ...fields[0], isPrimary: true, isUnique: true, nullable: false };
  }

  if (!fields.some((field) => field.name === "tenantId")) {
    fields.splice(1, 0, makeField("tenantId", "uuid"));
  }

  return {
    name,
    tableName: stringValue(record.tableName, tableNameFor(name)).replace(/-/g, "_"),
    fields,
    relations
  };
}

function repairSchemaFields(output: unknown): DataSchema {
  const record = isRecord(output) ? output : {};
  const rawEntities = Array.isArray(record.entities) ? record.entities : [];
  const entities =
    rawEntities.length > 0
      ? rawEntities.map(repairEntity)
      : [repairEntity({ name: "Record" }, 0)];

  return { entities };
}

function defaultIntent(): AppIntent {
  return {
    appName: "Recovered App",
    appType: "custom",
    features: ["record management"],
    entities: ["Record"],
    integrations_requested: [],
    assumptions: ["Generated during repair because upstream context was missing."]
  };
}

function defaultAuthRules(schema: DataSchema): AppSpec["authRules"] {
  const roles = [
    { name: "admin", description: "Full tenant administration." },
    { name: "member", description: "Can read and update assigned records." }
  ];
  const permissionMatrix: AppSpec["authRules"]["permissionMatrix"] = {};

  for (const role of roles) {
    permissionMatrix[role.name] = {};
    for (const entity of schema.entities) {
      permissionMatrix[role.name][entity.name] =
        role.name === "admin"
          ? { read: true, write: true, delete: true }
          : { read: true, write: true, delete: false };
    }
  }

  return { roles, permissionMatrix };
}

function repairAppSpecFields(output: unknown, context: RepairContext): AppSpec {
  const schema = context.schema ?? repairSchemaFields({});
  const record = isRecord(output) ? output : {};
  const generated = generateAppSpec(schema, context.intent ?? defaultIntent());
  const candidate = {
    pages: Array.isArray(record.pages) ? record.pages : generated.pages,
    apiEndpoints: Array.isArray(record.apiEndpoints)
      ? record.apiEndpoints
      : generated.apiEndpoints,
    authRules: isRecord(record.authRules) ? record.authRules : defaultAuthRules(schema),
    integrationHooks: Array.isArray(record.integrationHooks)
      ? record.integrationHooks
      : generated.integrationHooks,
    workflowStubs: Array.isArray(record.workflowStubs)
      ? record.workflowStubs
      : generated.workflowStubs
  };
  const parsed = AppSpecSchema.safeParse(candidate);

  return parsed.success ? parsed.data : generated;
}

function addMissingRelationInfrastructure(schema: DataSchema) {
  const byName = new Map(schema.entities.map((entity) => [entity.name, entity]));

  for (const entity of schema.entities) {
    entity.relations = entity.relations.filter((relation) => byName.has(relation.target));

    for (const relation of entity.relations) {
      if (
        relation.type === "belongsTo" &&
        !entity.fields.some((field) => field.name === relation.foreignKey)
      ) {
        entity.fields.push(makeField(relation.foreignKey, "uuid", { relation: true }));
      }

      const target = byName.get(relation.target);
      if (!target) {
        continue;
      }

      const inverseExists =
        relation.type === "belongsTo"
          ? target.relations.some(
              (candidate) =>
                (candidate.type === "hasMany" || candidate.type === "hasOne") &&
                candidate.target === entity.name &&
                candidate.foreignKey === relation.foreignKey
            )
          : target.relations.some(
              (candidate) =>
                candidate.type === "belongsTo" &&
                candidate.target === entity.name &&
                candidate.foreignKey === relation.foreignKey
            );

      if (!inverseExists) {
        target.relations.push({
          type: relation.type === "belongsTo" ? "hasMany" : "belongsTo",
          target: entity.name,
          foreignKey: relation.foreignKey,
          onDelete: relation.onDelete
        });
      }
    }
  }
}

function repairSchemaConsistency(output: unknown): DataSchema {
  const schema = repairSchemaFields(output);
  const seenTables = new Set<string>();

  for (const entity of schema.entities) {
    let tableName = tableNameFor(entity.name);
    if (seenTables.has(tableName)) {
      tableName = `${tableName}_${seenTables.size + 1}`;
    }
    entity.tableName = tableName;
    seenTables.add(tableName);
  }

  addMissingRelationInfrastructure(schema);
  return schema;
}

function resolveEntityName(schema: DataSchema, requested: string) {
  return (
    schema.entities.find((entity) => entity.name === requested)?.name ??
    schema.entities.find((entity) => entity.name.toLowerCase() === requested.toLowerCase())
      ?.name ??
    schema.entities[0]?.name ??
    "Record"
  );
}

function endpointForEntity(schema: DataSchema, entityName: string): ApiEndpoint {
  const entity = schema.entities.find((item) => item.name === entityName) ?? schema.entities[0];
  return {
    path: `/api/entities/${entity?.tableName ?? "records"}`,
    method: "GET",
    handler: `List ${entityName} records for the current tenant.`,
    boundEntity: entityName,
    authRequired: true,
    rateLimited: true
  };
}

function repairIntegrationAction(integrationId: string, action: string) {
  const integration = getIntegration(integrationId);
  if (!integration) {
    return action;
  }

  return integration.actions.some((item) => item.id === action)
    ? action
    : integration.actions[0]?.id ?? action;
}

function repairAppSpecConsistency(output: unknown, context: RepairContext): AppSpec {
  const schema = context.schema ?? repairSchemaFields({});
  const spec = repairAppSpecFields(output, context);
  const entityNames = new Set(schema.entities.map((entity) => entity.name));
  const firstEntity = schema.entities[0]?.name ?? "Record";

  spec.pages = spec.pages.map((page) => ({
    ...page,
    boundEntity: entityNames.has(page.boundEntity)
      ? page.boundEntity
      : resolveEntityName(schema, page.boundEntity)
  }));

  spec.apiEndpoints = spec.apiEndpoints.map((endpoint) => ({
    ...endpoint,
    boundEntity: entityNames.has(endpoint.boundEntity)
      ? endpoint.boundEntity
      : resolveEntityName(schema, endpoint.boundEntity)
  }));

  for (const page of spec.pages) {
    const hasEndpoint = spec.apiEndpoints.some(
      (endpoint) => endpoint.boundEntity === page.boundEntity
    );
    if (!hasEndpoint) {
      spec.apiEndpoints.push(endpointForEntity(schema, page.boundEntity));
    }
  }

  spec.workflowStubs = spec.workflowStubs
    .map((workflow) => {
      const integration = normalizeIntegrationId(workflow.integration);
      const registered = getIntegration(integration);
      if (!registered) {
        return undefined;
      }

      return {
        ...workflow,
        trigger: {
          ...workflow.trigger,
          entity: entityNames.has(workflow.trigger.entity)
            ? workflow.trigger.entity
            : firstEntity
        },
        integration,
        action: repairIntegrationAction(integration, workflow.action)
      };
    })
    .filter((workflow): workflow is AppSpec["workflowStubs"][number] => Boolean(workflow));

  spec.integrationHooks = spec.integrationHooks
    .map((hook) => {
      const integration = normalizeIntegrationId(hook.integration);
      const registered = getIntegration(integration);
      if (!registered) {
        return undefined;
      }

      return {
        ...hook,
        trigger: {
          ...hook.trigger,
          entity: entityNames.has(hook.trigger.entity) ? hook.trigger.entity : firstEntity
        },
        integration,
        action: repairIntegrationAction(integration, hook.action)
      };
    })
    .filter((hook): hook is AppSpec["integrationHooks"][number] => Boolean(hook));

  const roles = new Set(spec.authRules.roles.map((role) => role.name));
  const cleanedMatrix: AppSpec["authRules"]["permissionMatrix"] = {};
  for (const [role, matrix] of Object.entries(spec.authRules.permissionMatrix)) {
    if (!roles.has(role)) {
      continue;
    }
    cleanedMatrix[role] = {};
    for (const entity of schema.entities) {
      cleanedMatrix[role][entity.name] =
        matrix[entity.name] ?? (role === "admin"
          ? { read: true, write: true, delete: true }
          : { read: true, write: false, delete: false });
    }
  }

  spec.authRules.permissionMatrix =
    Object.keys(cleanedMatrix).length > 0 ? cleanedMatrix : defaultAuthRules(schema).permissionMatrix;

  return spec;
}

function fieldRepair(stage: PipelineStage, output: unknown, context: RepairContext) {
  if (stage === "intent") {
    return repairIntentFields(output);
  }

  if (stage === "schema") {
    return repairSchemaFields(output);
  }

  return repairAppSpecFields(output, context);
}

function consistencyRepair(stage: PipelineStage, output: unknown, context: RepairContext) {
  if (stage === "intent") {
    return repairIntentFields(output);
  }

  if (stage === "schema") {
    return repairSchemaConsistency(output);
  }

  return repairAppSpecConsistency(output, context);
}

export function repairStageOutput(
  stage: PipelineStage,
  output: unknown,
  initialIssues: ValidationIssue[],
  context: RepairContext = {}
): RepairResult {
  const log: RepairLogEntry[] = [];
  let current = output;
  let issues = initialIssues;

  const allStrategies: Array<{
    name: RepairStrategy;
    apply: (value: unknown) => unknown;
    message: string;
  }> = [
    {
      name: "structural_repair",
      apply: (value) => structuralRepair(stage, value, context),
      message: "Recovered parseable JSON or replaced truncated output with typed stage defaults."
    },
    {
      name: "field_repair",
      apply: (value) => fieldRepair(stage, value, context),
      message: "Filled missing or wrongly typed fields with narrow typed defaults."
    },
    {
      name: "consistency_repair",
      apply: (value) => consistencyRepair(stage, value, context),
      message: "Resolved cross-layer references, relation inverses, API coverage, and integration actions."
    }
  ];
  const needsStructuralRepair =
    typeof output === "string" || issues.some((issue) => issue.path === "$");
  const strategies = needsStructuralRepair ? allStrategies : allStrategies.slice(1);

  for (const strategy of strategies) {
    if (issues.length === 0) {
      break;
    }

    current = strategy.apply(current);
    const validation = validateStage(stage, current, { schema: context.schema });
    const outcome = validation.valid ? "repaired" : "escalated";
    log.push(makeLog(stage, strategy.name, issues, outcome, strategy.message));
    issues = validation.issues;

    if (validation.valid) {
      return { output: current, repaired: true, issues: [], log };
    }
  }

  if (issues.length > 0 && log.length > 0) {
    const last = log[log.length - 1];
    log[log.length - 1] = {
      ...last,
      outcome: "failed",
      message: `${last.message} Remaining validation issues: ${issues.length}.`
    };
  }

  return { output: current, repaired: issues.length === 0, issues, log };
}
