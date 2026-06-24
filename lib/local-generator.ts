import {
  normalizeIntegrationId,
  getIntegration
} from "@/lib/integrations";
import type {
  AppIntent,
  AppSpec,
  ApiEndpoint,
  DataSchema,
  EntityField,
  EntityRelation,
  EntitySchema,
  FieldType,
  IntegrationHook,
  IntegrationTriggerEvent,
  WorkflowStub
} from "@/lib/types";

interface EntityDraft {
  name: string;
  fields: Array<{ name: string; type: FieldType; nullable?: boolean; unique?: boolean }>;
}

interface WorkflowChoice {
  integration: string;
  action: string;
  entity: string;
  event: IntegrationTriggerEvent;
  condition?: string;
}

const stopWords = new Set([
  "a",
  "an",
  "the",
  "for",
  "with",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "when",
  "via",
  "by",
  "is",
  "it",
  "be",
  "as",
  "but",
  "also",
  "make",
  "build"
]);

function titleCase(input: string) {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(" ");
}

function pascalCase(input: string) {
  return titleCase(input).replace(/\s+/g, "");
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

function tableNameFor(entityName: string) {
  return snakeCase(pluralize(entityName));
}

function meaningfulWordCount(prompt: string) {
  return prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !stopWords.has(word)).length;
}

function includesAny(text: string, terms: string[]) {
  return terms.some((term) => text.includes(term));
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

export function detectIntegrations(prompt: string) {
  const text = prompt.toLowerCase();
  const detected: string[] = [];

  const patterns: Array<{ id: string; terms: string[] }> = [
    { id: "slack", terms: ["slack"] },
    { id: "salesforce", terms: ["salesforce"] },
    { id: "hubspot", terms: ["hubspot"] },
    { id: "whatsapp", terms: ["whatsapp", "whats app"] },
    { id: "gmail", terms: ["gmail", "email", "calendar"] },
    { id: "notion", terms: ["notion"] },
    { id: "airtable", terms: ["airtable"] },
    { id: "stripe", terms: ["stripe", "payment", "payments", "subscription"] },
    { id: "twilio_sms", terms: ["sms", "otp"] },
    { id: "webhook", terms: ["webhook"] },
    { id: "google_sheets", terms: ["google sheet", "google sheets", "spreadsheet"] },
    { id: "jira", terms: ["jira"] },
    { id: "github", terms: ["github"] },
    { id: "zapier", terms: ["zapier"] }
  ];

  for (const pattern of patterns) {
    if (pattern.id === "notion" && text.includes("like notion")) {
      continue;
    }
    if (includesAny(text, pattern.terms)) {
      detected.push(pattern.id);
    }
  }

  return unique(detected.map(normalizeIntegrationId));
}

export function draftIntentFromPrompt(prompt: string): unknown {
  const text = prompt.toLowerCase();
  const words = meaningfulWordCount(prompt);
  const integrations = detectIntegrations(prompt);
  const assumptions: string[] = [];
  let appName = "Custom Operations App";
  let appType = "custom";
  let entities = ["Record", "UserProfile", "Activity"];
  let features = ["role-based access", "record management", "workflow-ready API"];

  if (words < 4) {
    assumptions.push(
      "Prompt was too vague for a clarification round in this trial, so the system generated a minimal custom operations tracker."
    );
    return {
      appName: "Minimal Operations App",
      appType: "custom",
      entities,
      integrations_requested: integrations,
      assumptions
    };
  }

  if (includesAny(text, ["real estate", "lead", "leads", "deal", "deals", "crm"])) {
    appName = includesAny(text, ["real estate"])
      ? "Real Estate Agency CRM"
      : "CRM Workspace";
    appType = "crm";
    entities = includesAny(text, ["invoicing", "invoice"])
      ? ["Client", "Deal", "Project", "Invoice", "Task"]
      : ["Agent", "Lead", "Property", "Deal", "Activity"];
    features = ["lead tracking", "pipeline management", "admin analytics"];
  }

  if (includesAny(text, ["task manager", "engineering team", "task manager"])) {
    appName = "Engineering Task Manager";
    appType = "project_management";
    entities = ["TeamMember", "Project", "Task", "TaskComment"];
    features = ["task assignment", "priority tracking", "overdue monitoring"];
  }

  if (includesAny(text, ["inventory", "warehouse", "stock"])) {
    appName = "Warehouse Inventory System";
    appType = "inventory";
    entities = ["Supplier", "Product", "StockMovement", "LowStockAlert"];
    features = ["stock tracking", "supplier management", "low stock alerts"];
  }

  if (includesAny(text, ["hr", "employee", "leave request", "performance review"])) {
    appName = "Company HR Tool";
    appType = "hr_tool";
    entities = ["Employee", "LeaveRequest", "PerformanceReview", "Department"];
    features = ["employee records", "leave approvals", "performance reviews"];
  }

  if (includesAny(text, ["e-commerce", "ecommerce", "orders", "customers"])) {
    appName = "Ecommerce Operations Backend";
    appType = "ecommerce";
    entities = ["Product", "Customer", "Order", "OrderItem", "Payment"];
    features = ["catalog management", "order processing", "payment tracking"];
  }

  if (includesAny(text, ["event management", "organizer", "attendees", "qr"])) {
    appName = "Event Management Platform";
    appType = "custom";
    entities = ["Organizer", "Event", "Attendee", "Registration", "CheckIn"];
    features = ["event publishing", "attendee registration", "QR check-in"];
  }

  if (includesAny(text, ["project tracker", "milestones"])) {
    appName = "Project Tracker";
    appType = "project_management";
    entities = ["Project", "Milestone", "Task", "ProgressReport"];
    features = ["milestone tracking", "task sync", "weekly reporting"];
  }

  if (includesAny(text, ["notion", "doctors", "doctor"])) {
    appName = "Clinical Knowledge Workspace";
    appType = "doctor_notes";
    entities = ["Workspace", "Patient", "ClinicalNote", "CareTemplate"];
    features = ["structured notes", "patient context", "template library"];
    assumptions.push(
      "Interpreted 'like Notion for doctors' as a clinical knowledge workspace, not a general EHR."
    );
    assumptions.push(
      "Compliance workflows, prescribing, billing, and clinical decision support are out of MVP scope."
    );
  }

  if (includesAny(text, ["native mobile", "marketplace", "file uploads", "real-time chat"])) {
    appName = "Platform MVP";
    appType = "custom";
    entities = ["UserAccount", "Subscription", "ChatMessage", "FileAsset", "MarketplaceListing"];
    features = ["authentication", "payments", "role management", "chat audit trail"];
    assumptions.push(
      "Reduced overscoped platform to a web-first MVP with auth, billing metadata, roles, chat records, and upload metadata."
    );
    assumptions.push(
      "Native mobile apps, full marketplace operations, and live file storage integrations are documented cuts."
    );
  }

  if (includesAny(text, ["crm but also", "project manager but also", "invoicing"])) {
    appName = "Client Delivery CRM";
    appType = "custom";
    entities = ["Client", "Deal", "Project", "Invoice", "Task"];
    features = ["client pipeline", "project delivery", "invoice tracking"];
    assumptions.push(
      "Resolved conflicting domains by choosing a client delivery CRM that includes project and invoice workflows."
    );
  }

  if (includesAny(text, ["make it smart", "smart"])) {
    assumptions.push(
      "Defined 'smart' as priority suggestions, overdue detection, and automatic status summaries."
    );
    if (!features.includes("smart recommendations")) {
      features.push("smart recommendations");
    }
  }

  return {
    appName,
    appType,
    features,
    entities,
    integrations_requested: integrations,
    assumptions
  };
}

function field(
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

function entity(draft: EntityDraft): EntitySchema {
  const fields = [
    field("id", "uuid", { primary: true, unique: true }),
    field("tenantId", "uuid"),
    ...draft.fields.map((item) =>
      field(item.name, item.type, { nullable: item.nullable, unique: item.unique })
    )
  ];

  return {
    name: draft.name,
    tableName: tableNameFor(draft.name),
    fields,
    relations: []
  };
}

function addRelationPair(
  entities: EntitySchema[],
  sourceName: string,
  targetName: string,
  foreignKey: string,
  onDelete: EntityRelation["onDelete"] = "restrict"
) {
  const source = entities.find((item) => item.name === sourceName);
  const target = entities.find((item) => item.name === targetName);
  if (!source || !target) {
    return;
  }

  if (!source.fields.some((item) => item.name === foreignKey)) {
    source.fields.push(field(foreignKey, "uuid", { relation: true }));
  }

  source.relations.push({
    type: "belongsTo",
    target: targetName,
    foreignKey,
    onDelete
  });
  target.relations.push({
    type: "hasMany",
    target: sourceName,
    foreignKey,
    onDelete
  });
}

function draftsForIntent(intent: AppIntent): EntityDraft[] {
  const names = intent.entities.map(pascalCase);

  if (names.includes("Lead") && names.includes("Property")) {
    return [
      {
        name: "Agent",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true },
          { name: "role", type: "enum" }
        ]
      },
      {
        name: "Lead",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string" },
          { name: "phone", type: "string", nullable: true },
          { name: "source", type: "string", nullable: true },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Property",
        fields: [
          { name: "address", type: "string" },
          { name: "price", type: "currency" },
          { name: "status", type: "enum" },
          { name: "listingDate", type: "date", nullable: true }
        ]
      },
      {
        name: "Deal",
        fields: [
          { name: "stage", type: "enum" },
          { name: "value", type: "currency" },
          { name: "closingDate", type: "date", nullable: true }
        ]
      },
      {
        name: "Activity",
        fields: [
          { name: "type", type: "enum" },
          { name: "notes", type: "text", nullable: true },
          { name: "completedAt", type: "datetime", nullable: true }
        ]
      }
    ];
  }

  if (names.includes("TeamMember") || names.includes("TaskComment")) {
    return [
      {
        name: "TeamMember",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true },
          { name: "role", type: "enum" }
        ]
      },
      {
        name: "Project",
        fields: [
          { name: "name", type: "string" },
          { name: "status", type: "enum" },
          { name: "summary", type: "text", nullable: true }
        ]
      },
      {
        name: "Task",
        fields: [
          { name: "title", type: "string" },
          { name: "description", type: "text", nullable: true },
          { name: "dueDate", type: "date", nullable: true },
          { name: "priority", type: "enum" },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "TaskComment",
        fields: [
          { name: "body", type: "text" },
          { name: "createdAt", type: "datetime" }
        ]
      }
    ];
  }

  if (names.includes("StockMovement") || names.includes("LowStockAlert")) {
    return [
      {
        name: "Supplier",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", nullable: true },
          { name: "phone", type: "string", nullable: true }
        ]
      },
      {
        name: "Product",
        fields: [
          { name: "sku", type: "string", unique: true },
          { name: "name", type: "string" },
          { name: "reorderPoint", type: "number" },
          { name: "quantityOnHand", type: "number" }
        ]
      },
      {
        name: "StockMovement",
        fields: [
          { name: "movementType", type: "enum" },
          { name: "quantity", type: "number" },
          { name: "occurredAt", type: "datetime" }
        ]
      },
      {
        name: "LowStockAlert",
        fields: [
          { name: "threshold", type: "number" },
          { name: "status", type: "enum" },
          { name: "triggeredAt", type: "datetime" }
        ]
      }
    ];
  }

  if (names.includes("Employee") || names.includes("LeaveRequest")) {
    return [
      {
        name: "Department",
        fields: [
          { name: "name", type: "string" },
          { name: "costCenter", type: "string", nullable: true }
        ]
      },
      {
        name: "Employee",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true },
          { name: "status", type: "enum" },
          { name: "startDate", type: "date" }
        ]
      },
      {
        name: "LeaveRequest",
        fields: [
          { name: "startDate", type: "date" },
          { name: "endDate", type: "date" },
          { name: "status", type: "enum" },
          { name: "reason", type: "text", nullable: true }
        ]
      },
      {
        name: "PerformanceReview",
        fields: [
          { name: "period", type: "string" },
          { name: "rating", type: "number", nullable: true },
          { name: "summary", type: "text", nullable: true }
        ]
      }
    ];
  }

  if (names.includes("Order") || names.includes("Payment")) {
    return [
      {
        name: "Product",
        fields: [
          { name: "sku", type: "string", unique: true },
          { name: "name", type: "string" },
          { name: "price", type: "currency" },
          { name: "active", type: "boolean" }
        ]
      },
      {
        name: "Customer",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true },
          { name: "phone", type: "string", nullable: true }
        ]
      },
      {
        name: "Order",
        fields: [
          { name: "orderNumber", type: "string", unique: true },
          { name: "status", type: "enum" },
          { name: "total", type: "currency" }
        ]
      },
      {
        name: "OrderItem",
        fields: [
          { name: "quantity", type: "number" },
          { name: "unitPrice", type: "currency" }
        ]
      },
      {
        name: "Payment",
        fields: [
          { name: "provider", type: "string" },
          { name: "status", type: "enum" },
          { name: "amount", type: "currency" }
        ]
      }
    ];
  }

  if (names.includes("Registration") || names.includes("CheckIn")) {
    return [
      {
        name: "Organizer",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true }
        ]
      },
      {
        name: "Event",
        fields: [
          { name: "title", type: "string" },
          { name: "startsAt", type: "datetime" },
          { name: "venue", type: "string" },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Attendee",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", unique: true },
          { name: "phone", type: "string", nullable: true }
        ]
      },
      {
        name: "Registration",
        fields: [
          { name: "ticketCode", type: "string", unique: true },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "CheckIn",
        fields: [
          { name: "checkedInAt", type: "datetime" },
          { name: "qrCode", type: "string" }
        ]
      }
    ];
  }

  if (names.includes("Milestone") || names.includes("ProgressReport")) {
    return [
      {
        name: "Project",
        fields: [
          { name: "name", type: "string" },
          { name: "status", type: "enum" },
          { name: "owner", type: "string", nullable: true }
        ]
      },
      {
        name: "Milestone",
        fields: [
          { name: "name", type: "string" },
          { name: "dueDate", type: "date" },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Task",
        fields: [
          { name: "title", type: "string" },
          { name: "status", type: "enum" },
          { name: "priority", type: "enum" },
          { name: "dueDate", type: "date", nullable: true }
        ]
      },
      {
        name: "ProgressReport",
        fields: [
          { name: "weekOf", type: "date" },
          { name: "summary", type: "text" },
          { name: "health", type: "enum" }
        ]
      }
    ];
  }

  if (names.includes("ClinicalNote") || names.includes("CareTemplate")) {
    return [
      {
        name: "Workspace",
        fields: [
          { name: "name", type: "string" },
          { name: "specialty", type: "string", nullable: true }
        ]
      },
      {
        name: "Patient",
        fields: [
          { name: "displayName", type: "string" },
          { name: "medicalRecordNumber", type: "string", unique: true },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "ClinicalNote",
        fields: [
          { name: "title", type: "string" },
          { name: "body", type: "text" },
          { name: "tags", type: "json", nullable: true }
        ]
      },
      {
        name: "CareTemplate",
        fields: [
          { name: "name", type: "string" },
          { name: "sections", type: "json" },
          { name: "active", type: "boolean" }
        ]
      }
    ];
  }

  if (names.includes("Invoice") || names.includes("Client")) {
    return [
      {
        name: "Client",
        fields: [
          { name: "name", type: "string" },
          { name: "email", type: "string", nullable: true },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Deal",
        fields: [
          { name: "name", type: "string" },
          { name: "stage", type: "enum" },
          { name: "value", type: "currency" }
        ]
      },
      {
        name: "Project",
        fields: [
          { name: "name", type: "string" },
          { name: "status", type: "enum" },
          { name: "deadline", type: "date", nullable: true }
        ]
      },
      {
        name: "Invoice",
        fields: [
          { name: "invoiceNumber", type: "string", unique: true },
          { name: "amount", type: "currency" },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Task",
        fields: [
          { name: "title", type: "string" },
          { name: "status", type: "enum" },
          { name: "dueDate", type: "date", nullable: true }
        ]
      }
    ];
  }

  if (names.includes("Subscription") || names.includes("MarketplaceListing")) {
    return [
      {
        name: "UserAccount",
        fields: [
          { name: "email", type: "string", unique: true },
          { name: "role", type: "enum" },
          { name: "status", type: "enum" }
        ]
      },
      {
        name: "Subscription",
        fields: [
          { name: "plan", type: "string" },
          { name: "status", type: "enum" },
          { name: "renewsAt", type: "datetime", nullable: true }
        ]
      },
      {
        name: "ChatMessage",
        fields: [
          { name: "body", type: "text" },
          { name: "sentAt", type: "datetime" },
          { name: "channel", type: "string" }
        ]
      },
      {
        name: "FileAsset",
        fields: [
          { name: "fileName", type: "string" },
          { name: "storageKey", type: "string" },
          { name: "mimeType", type: "string" }
        ]
      },
      {
        name: "MarketplaceListing",
        fields: [
          { name: "title", type: "string" },
          { name: "status", type: "enum" },
          { name: "price", type: "currency", nullable: true }
        ]
      }
    ];
  }

  return unique(names).slice(0, 6).map((name) => ({
    name,
    fields: [
      { name: "name", type: "string" },
      { name: "status", type: "enum" },
      { name: "description", type: "text", nullable: true }
    ]
  }));
}

export function generateSchemaFromIntent(intent: AppIntent): DataSchema {
  const entities = draftsForIntent(intent).map(entity);
  const names = entities.map((item) => item.name);

  const relation = (source: string, target: string, foreignKey?: string) => {
    addRelationPair(entities, source, target, foreignKey ?? `${snakeCase(target)}Id`);
  };

  if (names.includes("Deal") && names.includes("Lead")) {
    relation("Lead", "Agent", "agentId");
    relation("Property", "Agent", "agentId");
    relation("Deal", "Lead", "leadId");
    relation("Deal", "Property", "propertyId");
    relation("Deal", "Agent", "agentId");
    relation("Activity", "Deal", "dealId");
  } else if (names.includes("TaskComment")) {
    relation("Project", "TeamMember", "ownerId");
    relation("Task", "Project", "projectId");
    relation("Task", "TeamMember", "assigneeId");
    relation("TaskComment", "Task", "taskId");
    relation("TaskComment", "TeamMember", "authorId");
  } else if (names.includes("StockMovement")) {
    relation("Product", "Supplier", "supplierId");
    relation("StockMovement", "Product", "productId");
    relation("LowStockAlert", "Product", "productId");
  } else if (names.includes("LeaveRequest")) {
    relation("Employee", "Department", "departmentId");
    relation("LeaveRequest", "Employee", "employeeId");
    relation("PerformanceReview", "Employee", "employeeId");
  } else if (names.includes("OrderItem")) {
    relation("Order", "Customer", "customerId");
    relation("OrderItem", "Order", "orderId");
    relation("OrderItem", "Product", "productId");
    relation("Payment", "Order", "orderId");
  } else if (names.includes("Registration")) {
    relation("Event", "Organizer", "organizerId");
    relation("Registration", "Event", "eventId");
    relation("Registration", "Attendee", "attendeeId");
    relation("CheckIn", "Registration", "registrationId");
  } else if (names.includes("Milestone")) {
    relation("Milestone", "Project", "projectId");
    relation("Task", "Project", "projectId");
    relation("Task", "Milestone", "milestoneId");
    relation("ProgressReport", "Project", "projectId");
  } else if (names.includes("ClinicalNote")) {
    relation("Patient", "Workspace", "workspaceId");
    relation("ClinicalNote", "Patient", "patientId");
    relation("CareTemplate", "Workspace", "workspaceId");
  } else if (names.includes("Invoice")) {
    relation("Deal", "Client", "clientId");
    relation("Project", "Client", "clientId");
    relation("Invoice", "Project", "projectId");
    relation("Task", "Project", "projectId");
  } else if (names.includes("Subscription")) {
    relation("Subscription", "UserAccount", "userAccountId");
    relation("ChatMessage", "UserAccount", "senderId");
    relation("FileAsset", "UserAccount", "ownerId");
    relation("MarketplaceListing", "UserAccount", "sellerId");
  } else if (entities.length > 1) {
    relation(entities[1].name, entities[0].name);
  }

  return { entities };
}

function readableEntity(entityName: string) {
  return titleCase(entityName);
}

function entityListRoute(entityName: string) {
  return `/${tableNameFor(entityName).replace(/_/g, "-")}`;
}

function endpointBase(entity: EntitySchema) {
  return `/api/entities/${entity.tableName}`;
}

function buildPages(schema: DataSchema): AppSpec["pages"] {
  const first = schema.entities[0]?.name ?? "Record";
  const pages: AppSpec["pages"] = [
    {
      name: "Operations Dashboard",
      route: "/dashboard",
      layout: "dashboard",
      boundEntity: first,
      components: ["chart", "card", "table"]
    }
  ];

  for (const entityItem of schema.entities) {
    const base = entityListRoute(entityItem.name);
    pages.push({
      name: `${readableEntity(entityItem.name)} List`,
      route: base,
      layout: "list",
      boundEntity: entityItem.name,
      components: ["table", "card"]
    });
    pages.push({
      name: `${readableEntity(entityItem.name)} Detail`,
      route: `${base}/[id]`,
      layout: "detail",
      boundEntity: entityItem.name,
      components: ["form", "card"]
    });
  }

  pages.push({
    name: "Workspace Settings",
    route: "/settings",
    layout: "settings",
    boundEntity: first,
    components: ["form"]
  });

  return pages;
}

function buildApiEndpoints(schema: DataSchema): ApiEndpoint[] {
  const endpoints: ApiEndpoint[] = [];
  const first = schema.entities[0];

  if (first) {
    endpoints.push({
      path: `${endpointBase(first)}/analytics`,
      method: "GET",
      handler: `Return dashboard metrics for ${first.name}.`,
      boundEntity: first.name,
      authRequired: true,
      rateLimited: true
    });
    endpoints.push({
      path: "/api/settings",
      method: "GET",
      handler: `Return workspace settings scoped to ${first.name}.`,
      boundEntity: first.name,
      authRequired: true,
      rateLimited: false
    });
  }

  for (const entityItem of schema.entities) {
    const base = endpointBase(entityItem);
    endpoints.push(
      {
        path: base,
        method: "GET",
        handler: `List ${entityItem.name} records for the current tenant.`,
        boundEntity: entityItem.name,
        authRequired: true,
        rateLimited: true
      },
      {
        path: base,
        method: "POST",
        handler: `Create a ${entityItem.name} record with tenant scoping.`,
        boundEntity: entityItem.name,
        authRequired: true,
        rateLimited: true
      },
      {
        path: `${base}/:id`,
        method: "GET",
        handler: `Read one ${entityItem.name} record by id.`,
        boundEntity: entityItem.name,
        authRequired: true,
        rateLimited: true
      },
      {
        path: `${base}/:id`,
        method: "PATCH",
        handler: `Update one ${entityItem.name} record by id.`,
        boundEntity: entityItem.name,
        authRequired: true,
        rateLimited: true
      },
      {
        path: `${base}/:id`,
        method: "DELETE",
        handler: `Soft-delete one ${entityItem.name} record by id.`,
        boundEntity: entityItem.name,
        authRequired: true,
        rateLimited: true
      }
    );
  }

  return endpoints;
}

function buildAuthRules(schema: DataSchema): AppSpec["authRules"] {
  const roles = [
    { name: "admin", description: "Full tenant administration." },
    { name: "manager", description: "Can manage operational records and workflows." },
    { name: "member", description: "Can read and update assigned records." },
    { name: "viewer", description: "Read-only access." }
  ];

  const permissionMatrix: AppSpec["authRules"]["permissionMatrix"] = {};
  for (const role of roles) {
    permissionMatrix[role.name] = {};
    for (const entityItem of schema.entities) {
      permissionMatrix[role.name][entityItem.name] =
        role.name === "admin"
          ? { read: true, write: true, delete: true }
          : role.name === "manager"
            ? { read: true, write: true, delete: false }
            : role.name === "member"
              ? { read: true, write: true, delete: false }
              : { read: true, write: false, delete: false };
    }
  }

  return { roles, permissionMatrix };
}

function firstExistingEntity(schema: DataSchema, candidates: string[]) {
  return (
    candidates.find((candidate) =>
      schema.entities.some((entityItem) => entityItem.name === candidate)
    ) ??
    schema.entities[0]?.name ??
    "Record"
  );
}

function workflowChoiceFor(integration: string, schema: DataSchema): WorkflowChoice {
  if (integration === "slack") {
    return {
      integration,
      action: "send_channel_message",
      entity: firstExistingEntity(schema, ["Task", "LeaveRequest", "Project", "Deal"]),
      event: "status_changed",
      condition: "status indicates attention is required"
    };
  }

  if (integration === "whatsapp") {
    return {
      integration,
      action: "send_template_message",
      entity: firstExistingEntity(schema, ["Deal", "Registration", "Order", "Lead"]),
      event: "status_changed",
      condition: "status === 'closed' or confirmation is ready"
    };
  }

  if (integration === "gmail") {
    return {
      integration,
      action: "send_email",
      entity: firstExistingEntity(schema, ["Order", "LowStockAlert", "Registration", "Task"]),
      event: "created",
      condition: "notification recipient is available"
    };
  }

  if (integration === "stripe") {
    return {
      integration,
      action: schema.entities.some((entityItem) => entityItem.name === "Subscription")
        ? "manage_subscription"
        : "charge_payment",
      entity: firstExistingEntity(schema, ["Payment", "Subscription", "Order"]),
      event: "created"
    };
  }

  if (integration === "jira") {
    return {
      integration,
      action: "create_issue",
      entity: firstExistingEntity(schema, ["Task", "Milestone", "Project"]),
      event: "created"
    };
  }

  if (integration === "google_sheets") {
    return {
      integration,
      action: "append_row",
      entity: firstExistingEntity(schema, ["ProgressReport", "Product", "Project"]),
      event: "updated",
      condition: "weekly export window is active"
    };
  }

  if (integration === "salesforce") {
    return {
      integration,
      action: "upsert_opportunity",
      entity: firstExistingEntity(schema, ["Deal", "Lead", "Client"]),
      event: "updated"
    };
  }

  if (integration === "hubspot") {
    return {
      integration,
      action: "upsert_contact",
      entity: firstExistingEntity(schema, ["Lead", "Customer", "Client"]),
      event: "updated"
    };
  }

  if (integration === "webhook") {
    return {
      integration,
      action: "post_payload",
      entity: schema.entities[0]?.name ?? "Record",
      event: "updated"
    };
  }

  return {
    integration,
    action: getIntegration(integration)?.actions[0]?.id ?? "post_payload",
    entity: schema.entities[0]?.name ?? "Record",
    event: "updated"
  };
}

function payloadForEntity(schema: DataSchema, entityName: string, action: string) {
  const entityItem = schema.entities.find((item) => item.name === entityName);
  const fields = entityItem?.fields.filter((item) => !item.isRelation).slice(0, 5) ?? [];
  const payload: Record<string, string> = {};

  for (const item of fields) {
    payload[item.name] = `{{${entityName}.${item.name}}}`;
  }

  if (action === "send_channel_message" || action === "post_status_block") {
    payload.channelId = "{{integration.slack.channelId}}";
    payload.text = `${entityName} update: {{${entityName}.id}}`;
  }

  if (action === "send_dm") {
    payload.userId = "{{recipient.slackUserId}}";
    payload.text = `${entityName} update: {{${entityName}.id}}`;
  }

  if (action.includes("email") && !payload.to) {
    payload.to = "{{recipient.email}}";
    payload.subject = `${entityName} notification`;
  }

  if (
    (action === "send_template_message" ||
      action === "send_notification" ||
      action === "trigger_conversation") &&
    !payload.to
  ) {
    payload.to = "{{recipient.phone}}";
    payload.templateId = `${snakeCase(entityName)}_notification`;
  }

  return payload;
}

function buildWorkflowStubs(schema: DataSchema, intent: AppIntent): WorkflowStub[] {
  const integrations = unique(intent.integrations_requested.map(normalizeIntegrationId));

  return integrations
    .map((integration) => workflowChoiceFor(integration, schema))
    .filter((choice) => Boolean(getIntegration(choice.integration)))
    .map((choice) => ({
      name: `${titleCase(choice.integration)} ${readableEntity(choice.entity)} workflow`,
      trigger: {
        entity: choice.entity,
        event: choice.event,
        ...(choice.condition ? { condition: choice.condition } : {})
      },
      integration: choice.integration,
      action: choice.action,
      payload: payloadForEntity(schema, choice.entity, choice.action)
    }));
}

function buildIntegrationHooks(workflows: WorkflowStub[]): IntegrationHook[] {
  return workflows.map((workflow, index) => ({
    id: `${workflow.integration}_${snakeCase(workflow.trigger.entity)}_${index + 1}`,
    integration: workflow.integration,
    action: workflow.action,
    trigger: workflow.trigger,
    description: workflow.name,
    payloadSchema: Object.fromEntries(
      Object.keys(workflow.payload).map((key) => [key, "string"])
    )
  }));
}

export function generateAppSpec(schema: DataSchema, intent: AppIntent): AppSpec {
  const workflowStubs = buildWorkflowStubs(schema, intent);

  return {
    pages: buildPages(schema),
    apiEndpoints: buildApiEndpoints(schema),
    authRules: buildAuthRules(schema),
    integrationHooks: buildIntegrationHooks(workflowStubs),
    workflowStubs
  };
}
