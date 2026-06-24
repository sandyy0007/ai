import { getIntegration, isValidIntegrationAction } from "@/lib/integrations";
import {
  AppIntentSchema,
  AppSpecSchema,
  DataSchemaSchema,
  type AppSpec,
  type DataSchema,
  type EntityRelation,
  type EntitySchema,
  type PipelineStage,
  type ValidationIssue,
  type ValidationResult
} from "@/lib/types";
import type { ZodIssue } from "zod";

interface ValidationContext {
  schema?: DataSchema;
}

function pathFor(issue: ZodIssue) {
  return issue.path.length ? issue.path.join(".") : "$";
}

function zodIssues(stage: PipelineStage, issues: ZodIssue[]): ValidationIssue[] {
  return issues.map((issue) => ({
    stage,
    code: "schema_mismatch",
    path: pathFor(issue),
    message: issue.message,
    severity: "error"
  }));
}

function fail(
  stage: PipelineStage,
  code: string,
  path: string,
  message: string,
  details?: ValidationIssue["details"]
): ValidationIssue {
  return { stage, code, path, message, severity: "error", details };
}

function entityMap(schema: DataSchema) {
  return new Map(schema.entities.map((entity) => [entity.name, entity]));
}

function hasField(entity: EntitySchema, fieldName: string) {
  return entity.fields.some((field) => field.name === fieldName);
}

function hasInverseRelation(
  source: EntitySchema,
  relation: EntityRelation,
  target: EntitySchema
) {
  if (relation.type === "belongsTo") {
    return target.relations.some(
      (candidate) =>
        (candidate.type === "hasMany" || candidate.type === "hasOne") &&
        candidate.target === source.name &&
        candidate.foreignKey === relation.foreignKey
    );
  }

  return target.relations.some(
    (candidate) =>
      candidate.type === "belongsTo" &&
      candidate.target === source.name &&
      candidate.foreignKey === relation.foreignKey
  );
}

function validateDataSchemaConsistency(schema: DataSchema): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byName = entityMap(schema);
  const tableNames = new Set<string>();

  schema.entities.forEach((entity, entityIndex) => {
    const entityPath = `entities.${entityIndex}`;
    if (tableNames.has(entity.tableName)) {
      issues.push(
        fail(
          "schema",
          "duplicate_table",
          `${entityPath}.tableName`,
          `Duplicate table name ${entity.tableName}.`
        )
      );
    }
    tableNames.add(entity.tableName);

    if (!hasField(entity, "tenantId")) {
      issues.push(
        fail(
          "schema",
          "missing_tenant_id",
          `${entityPath}.fields`,
          `${entity.name} is missing tenantId.`
        )
      );
    }

    if (!entity.fields.some((field) => field.isPrimary)) {
      issues.push(
        fail(
          "schema",
          "missing_primary_key",
          `${entityPath}.fields`,
          `${entity.name} is missing a primary key field.`
        )
      );
    }

    entity.relations.forEach((relation, relationIndex) => {
      const relationPath = `${entityPath}.relations.${relationIndex}`;
      const target = byName.get(relation.target);
      if (!target) {
        issues.push(
          fail(
            "schema",
            "unknown_relation_target",
            `${relationPath}.target`,
            `${entity.name} references unknown entity ${relation.target}.`
          )
        );
        return;
      }

      if (relation.type === "belongsTo" && !hasField(entity, relation.foreignKey)) {
        issues.push(
          fail(
            "schema",
            "missing_foreign_key",
            `${relationPath}.foreignKey`,
            `${entity.name} relation to ${relation.target} lacks field ${relation.foreignKey}.`
          )
        );
      }

      if (!hasInverseRelation(entity, relation, target)) {
        issues.push(
          fail(
            "schema",
            "missing_inverse_relation",
            relationPath,
            `${entity.name}.${relation.type}(${relation.target}) is not bidirectionally consistent.`
          )
        );
      }
    });
  });

  return issues;
}

function validatePageApiConsistency(spec: AppSpec, schema: DataSchema): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const entityNames = new Set(schema.entities.map((entity) => entity.name));
  const roles = new Set(spec.authRules.roles.map((role) => role.name));

  spec.pages.forEach((page, index) => {
    if (!entityNames.has(page.boundEntity)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_page_entity",
          `pages.${index}.boundEntity`,
          `Page ${page.name} references unknown entity ${page.boundEntity}.`
        )
      );
    }

    const hasEndpoint = spec.apiEndpoints.some(
      (endpoint) => endpoint.boundEntity === page.boundEntity
    );
    if (!hasEndpoint) {
      issues.push(
        fail(
          "appSpec",
          "page_without_api",
          `pages.${index}`,
          `Page ${page.name} has no corresponding API endpoint.`
        )
      );
    }
  });

  spec.apiEndpoints.forEach((endpoint, index) => {
    if (!entityNames.has(endpoint.boundEntity)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_endpoint_entity",
          `apiEndpoints.${index}.boundEntity`,
          `Endpoint ${endpoint.path} references unknown entity ${endpoint.boundEntity}.`
        )
      );
    }
  });

  Object.entries(spec.authRules.permissionMatrix).forEach(([role, matrix]) => {
    if (!roles.has(role)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_auth_role",
          `authRules.permissionMatrix.${role}`,
          `Permission matrix references undefined role ${role}.`
        )
      );
    }

    Object.keys(matrix).forEach((entityName) => {
      if (!entityNames.has(entityName)) {
        issues.push(
          fail(
            "appSpec",
            "unknown_auth_entity",
            `authRules.permissionMatrix.${role}.${entityName}`,
            `Permission matrix references unknown entity ${entityName}.`
          )
        );
      }
    });
  });

  spec.integrationHooks.forEach((hook, index) => {
    if (!entityNames.has(hook.trigger.entity)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_hook_entity",
          `integrationHooks.${index}.trigger.entity`,
          `Integration hook ${hook.id} references unknown entity ${hook.trigger.entity}.`
        )
      );
    }

    if (!getIntegration(hook.integration)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_integration",
          `integrationHooks.${index}.integration`,
          `Integration hook ${hook.id} references unregistered integration ${hook.integration}.`
        )
      );
    } else if (!isValidIntegrationAction(hook.integration, hook.action)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_integration_action",
          `integrationHooks.${index}.action`,
          `Integration hook ${hook.id} references invalid action ${hook.action}.`
        )
      );
    }
  });

  spec.workflowStubs.forEach((workflow, index) => {
    if (!entityNames.has(workflow.trigger.entity)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_workflow_entity",
          `workflowStubs.${index}.trigger.entity`,
          `Workflow ${workflow.name} references unknown entity ${workflow.trigger.entity}.`
        )
      );
    }

    if (!getIntegration(workflow.integration)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_integration",
          `workflowStubs.${index}.integration`,
          `Workflow ${workflow.name} references unregistered integration ${workflow.integration}.`
        )
      );
    } else if (!isValidIntegrationAction(workflow.integration, workflow.action)) {
      issues.push(
        fail(
          "appSpec",
          "unknown_integration_action",
          `workflowStubs.${index}.action`,
          `Workflow ${workflow.name} references invalid action ${workflow.action}.`
        )
      );
    }
  });

  return issues;
}

export function validateStage(
  stage: PipelineStage,
  output: unknown,
  context: ValidationContext = {}
): ValidationResult {
  try {
    if (stage === "intent") {
      const parsed = AppIntentSchema.safeParse(output);
      return parsed.success
        ? { valid: true, issues: [] }
        : { valid: false, issues: zodIssues(stage, parsed.error.issues) };
    }

    if (stage === "schema") {
      const parsed = DataSchemaSchema.safeParse(output);
      if (!parsed.success) {
        return { valid: false, issues: zodIssues(stage, parsed.error.issues) };
      }

      const issues = validateDataSchemaConsistency(parsed.data);
      return { valid: issues.length === 0, issues };
    }

    const parsed = AppSpecSchema.safeParse(output);
    if (!parsed.success) {
      return { valid: false, issues: zodIssues(stage, parsed.error.issues) };
    }

    if (!context.schema) {
      return {
        valid: false,
        issues: [
          fail(
            "appSpec",
            "missing_validation_context",
            "$",
            "AppSpec validation requires the DataSchema context."
          )
        ]
      };
    }

    const issues = validatePageApiConsistency(parsed.data, context.schema);
    return { valid: issues.length === 0, issues };
  } catch (error) {
    return {
      valid: false,
      issues: [
        fail(
          stage,
          "validation_exception",
          "$",
          error instanceof Error ? error.message : "Unknown validation failure."
        )
      ]
    };
  }
}
