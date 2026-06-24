import type { IntegrationDefinition, TriggerDescriptor } from "@/lib/types";

const recordChangeTriggers: TriggerDescriptor[] = [
  {
    id: "record_created",
    description: "A bound entity record is created.",
    events: ["created"]
  },
  {
    id: "record_updated",
    description: "A bound entity record is updated.",
    events: ["updated", "status_changed"]
  }
];

export const integrationRegistry: IntegrationDefinition[] = [
  {
    id: "slack",
    displayName: "Slack",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Registry metadata and workflow payloads are implemented; live OAuth/API calls are stubbed.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "send_channel_message",
        description: "Send a message to a configured Slack channel.",
        inputSchema: { channelId: "string", text: "string", blocks: "json" },
        outputSchema: { messageTs: "string", channelId: "string" }
      },
      {
        id: "send_dm",
        description: "Send a direct message to a Slack user.",
        inputSchema: { userId: "string", text: "string" },
        outputSchema: { messageTs: "string" }
      },
      {
        id: "post_status_block",
        description: "Post a formatted status block.",
        inputSchema: { channelId: "string", title: "string", fields: "json" },
        outputSchema: { messageTs: "string" }
      }
    ]
  },
  {
    id: "salesforce",
    displayName: "Salesforce",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Entity mapping stubs include REST resource names and typed payloads.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "upsert_lead",
        description: "Create or update a Salesforce Lead.",
        inputSchema: { externalId: "string", name: "string", email: "string" },
        outputSchema: { salesforceId: "string" }
      },
      {
        id: "upsert_contact",
        description: "Create or update a Salesforce Contact.",
        inputSchema: { externalId: "string", name: "string", email: "string" },
        outputSchema: { salesforceId: "string" }
      },
      {
        id: "upsert_opportunity",
        description: "Create or update a Salesforce Opportunity.",
        inputSchema: { externalId: "string", amount: "currency", stage: "string" },
        outputSchema: { salesforceId: "string" }
      },
      {
        id: "upsert_account",
        description: "Create or update a Salesforce Account.",
        inputSchema: { externalId: "string", accountName: "string" },
        outputSchema: { salesforceId: "string" }
      }
    ]
  },
  {
    id: "hubspot",
    displayName: "HubSpot",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Contact, sequence, and deal-stage actions are represented with typed payload stubs.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "upsert_contact",
        description: "Create or update a HubSpot contact.",
        inputSchema: { email: "string", firstName: "string", lastName: "string" },
        outputSchema: { hubspotContactId: "string" }
      },
      {
        id: "add_to_sequence",
        description: "Enroll a contact in a HubSpot sequence.",
        inputSchema: { contactId: "string", sequenceId: "string" },
        outputSchema: { enrollmentId: "string" }
      },
      {
        id: "update_deal_stage",
        description: "Update a HubSpot deal stage.",
        inputSchema: { dealId: "string", stage: "string" },
        outputSchema: { dealId: "string", stage: "string" }
      }
    ]
  },
  {
    id: "whatsapp",
    displayName: "WhatsApp via Twilio",
    authType: "api_key",
    implemented: true,
    implementationNote:
      "Template notification payloads are generated; Twilio transport is stubbed.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "send_template_message",
        description: "Send a WhatsApp template message.",
        inputSchema: { to: "string", templateId: "string", variables: "json" },
        outputSchema: { messageSid: "string" }
      },
      {
        id: "send_notification",
        description: "Send a free-form WhatsApp notification.",
        inputSchema: { to: "string", body: "string" },
        outputSchema: { messageSid: "string" }
      },
      {
        id: "trigger_conversation",
        description: "Start a WhatsApp conversation flow.",
        inputSchema: { to: "string", flowId: "string", context: "json" },
        outputSchema: { conversationId: "string" }
      }
    ]
  },
  {
    id: "gmail",
    displayName: "Gmail / Google Workspace",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Email, calendar, and sheet update action metadata is implemented; live calls are stubbed.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "send_email",
        description: "Send an email from a connected Google Workspace account.",
        inputSchema: { to: "string", subject: "string", htmlBody: "string" },
        outputSchema: { messageId: "string" }
      },
      {
        id: "create_calendar_event",
        description: "Create a Google Calendar event.",
        inputSchema: { calendarId: "string", start: "datetime", end: "datetime", title: "string" },
        outputSchema: { eventId: "string" }
      },
      {
        id: "update_sheet",
        description: "Update a Google Sheet row from an app record.",
        inputSchema: { spreadsheetId: "string", range: "string", values: "json" },
        outputSchema: { updatedRange: "string" }
      }
    ]
  },
  {
    id: "stripe",
    displayName: "Stripe",
    authType: "api_key",
    implemented: true,
    implementationNote:
      "Billing workflow metadata is implemented; live Stripe client calls are stubbed.",
    triggers: [
      {
        id: "payment_event",
        description: "Subscription or payment event.",
        events: ["created", "updated", "status_changed"]
      }
    ],
    actions: [
      {
        id: "create_customer",
        description: "Create a Stripe customer.",
        inputSchema: { email: "string", name: "string", externalId: "string" },
        outputSchema: { customerId: "string" }
      },
      {
        id: "charge_payment",
        description: "Create a payment intent or charge.",
        inputSchema: { customerId: "string", amount: "currency", currency: "string" },
        outputSchema: { paymentIntentId: "string", status: "string" }
      },
      {
        id: "manage_subscription",
        description: "Create or update a subscription.",
        inputSchema: { customerId: "string", priceId: "string", quantity: "number" },
        outputSchema: { subscriptionId: "string", status: "string" }
      },
      {
        id: "issue_refund",
        description: "Issue a refund for a payment.",
        inputSchema: { paymentIntentId: "string", amount: "currency" },
        outputSchema: { refundId: "string" }
      }
    ]
  },
  {
    id: "webhook",
    displayName: "Generic Webhook",
    authType: "webhook_secret",
    implemented: true,
    implementationNote:
      "Webhook payload shape, HMAC signing metadata, and trigger mapping are implemented.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "post_payload",
        description: "POST a structured payload with HMAC signature headers.",
        inputSchema: { url: "string", body: "json", signatureHeader: "string" },
        outputSchema: { statusCode: "number", responseBody: "json" }
      }
    ]
  },
  {
    id: "google_sheets",
    displayName: "Google Sheets",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Append, update, and tab creation metadata is implemented; live Sheets API calls are stubbed.",
    triggers: [
      {
        id: "data_export",
        description: "A data export event from an app entity.",
        events: ["created", "updated"]
      }
    ],
    actions: [
      {
        id: "append_row",
        description: "Append a row to a Google Sheet.",
        inputSchema: { spreadsheetId: "string", tabName: "string", values: "json" },
        outputSchema: { rowNumber: "number" }
      },
      {
        id: "update_cell",
        description: "Update a single cell.",
        inputSchema: { spreadsheetId: "string", cell: "string", value: "string" },
        outputSchema: { updatedRange: "string" }
      },
      {
        id: "create_sheet_tab",
        description: "Create a new tab in a spreadsheet.",
        inputSchema: { spreadsheetId: "string", tabName: "string" },
        outputSchema: { tabId: "string" }
      }
    ]
  },
  {
    id: "jira",
    displayName: "Jira",
    authType: "oauth2",
    implemented: true,
    implementationNote:
      "Issue creation and update metadata is implemented; live Atlassian calls are stubbed.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "create_issue",
        description: "Create a Jira issue.",
        inputSchema: { projectKey: "string", summary: "string", description: "text" },
        outputSchema: { issueKey: "string" }
      },
      {
        id: "update_status",
        description: "Transition a Jira issue status.",
        inputSchema: { issueKey: "string", status: "string" },
        outputSchema: { issueKey: "string", status: "string" }
      },
      {
        id: "add_comment",
        description: "Add a comment to a Jira issue.",
        inputSchema: { issueKey: "string", comment: "text" },
        outputSchema: { commentId: "string" }
      },
      {
        id: "assign_user",
        description: "Assign a Jira issue to a user.",
        inputSchema: { issueKey: "string", accountId: "string" },
        outputSchema: { issueKey: "string", accountId: "string" }
      }
    ]
  },
  {
    id: "notion",
    displayName: "Notion",
    authType: "oauth2",
    implemented: false,
    implementationNote:
      "Stubbed registry entry only. Live API mapping is a deliberate follow-up.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "create_page",
        description: "Create a Notion page.",
        inputSchema: { databaseId: "string", title: "string", properties: "json" },
        outputSchema: { pageId: "string" }
      },
      {
        id: "append_block",
        description: "Append a content block.",
        inputSchema: { pageId: "string", block: "json" },
        outputSchema: { blockId: "string" }
      },
      {
        id: "update_database_row",
        description: "Update a database row.",
        inputSchema: { pageId: "string", properties: "json" },
        outputSchema: { pageId: "string" }
      }
    ]
  },
  {
    id: "airtable",
    displayName: "Airtable",
    authType: "api_key",
    implemented: false,
    implementationNote:
      "Stubbed registry entry only. The action contract is present for future transport work.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "create_record",
        description: "Create an Airtable record.",
        inputSchema: { baseId: "string", tableId: "string", fields: "json" },
        outputSchema: { recordId: "string" }
      },
      {
        id: "update_field",
        description: "Update a field on an Airtable record.",
        inputSchema: { recordId: "string", fieldName: "string", value: "string" },
        outputSchema: { recordId: "string" }
      },
      {
        id: "trigger_automation",
        description: "Trigger an Airtable automation.",
        inputSchema: { webhookUrl: "string", payload: "json" },
        outputSchema: { statusCode: "number" }
      }
    ]
  },
  {
    id: "twilio_sms",
    displayName: "Twilio SMS",
    authType: "api_key",
    implemented: false,
    implementationNote:
      "Stubbed registry entry only; WhatsApp via Twilio is the implemented Twilio path.",
    triggers: [...recordChangeTriggers],
    actions: [
      {
        id: "send_sms",
        description: "Send an SMS notification.",
        inputSchema: { to: "string", body: "string" },
        outputSchema: { messageSid: "string" }
      },
      {
        id: "trigger_otp",
        description: "Trigger an OTP flow.",
        inputSchema: { to: "string", purpose: "string" },
        outputSchema: { verificationSid: "string" }
      }
    ]
  },
  {
    id: "github",
    displayName: "GitHub",
    authType: "oauth2",
    implemented: false,
    implementationNote:
      "Stubbed registry entry only. Useful for generated developer workflow apps.",
    triggers: [
      {
        id: "dev_workflow_trigger",
        description: "A development workflow event.",
        events: ["created", "updated", "status_changed"]
      }
    ],
    actions: [
      {
        id: "create_issue",
        description: "Create a GitHub issue.",
        inputSchema: { owner: "string", repo: "string", title: "string", body: "text" },
        outputSchema: { issueUrl: "string" }
      },
      {
        id: "comment_on_pr",
        description: "Comment on a pull request.",
        inputSchema: { owner: "string", repo: "string", pullNumber: "number", body: "text" },
        outputSchema: { commentUrl: "string" }
      },
      {
        id: "trigger_workflow_dispatch",
        description: "Trigger a workflow dispatch.",
        inputSchema: { owner: "string", repo: "string", workflowId: "string", ref: "string" },
        outputSchema: { accepted: "boolean" }
      }
    ]
  },
  {
    id: "zapier",
    displayName: "Zapier Webhook",
    authType: "webhook_secret",
    implemented: false,
    implementationNote:
      "Stubbed registry entry only. Generic webhook is implemented and can power this later.",
    triggers: [
      {
        id: "any_trigger",
        description: "Any app trigger that emits a structured payload.",
        events: ["created", "updated", "deleted", "status_changed"]
      }
    ],
    actions: [
      {
        id: "send_webhook_payload",
        description: "Send a payload to a Zapier webhook URL.",
        inputSchema: { webhookUrl: "string", payload: "json" },
        outputSchema: { statusCode: "number" }
      }
    ]
  }
];

export function getIntegration(id: string) {
  return integrationRegistry.find((integration) => integration.id === id);
}

export function isRegisteredIntegration(id: string) {
  return Boolean(getIntegration(id));
}

export function isValidIntegrationAction(integrationId: string, actionId: string) {
  return Boolean(
    getIntegration(integrationId)?.actions.some((action) => action.id === actionId)
  );
}

export const integrationAliasMap: Record<string, string> = {
  email: "gmail",
  mail: "gmail",
  google_workspace: "gmail",
  google_sheet: "google_sheets",
  google_sheets_api: "google_sheets",
  sheets: "google_sheets",
  twilio: "whatsapp",
  sms: "twilio_sms",
  jira_cloud: "jira",
  github_actions: "github",
  zapier_webhook: "zapier"
};

export function normalizeIntegrationId(input: string) {
  const normalized = input.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return integrationAliasMap[normalized] ?? normalized;
}
