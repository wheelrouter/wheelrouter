export const API_KEY_AUTOMATION_RESTRICTED_ACTIONS = Object.freeze([
  "create_api_key",
  "provider_models_probe",
  "provider_chat_completion",
  "record_smoke_evidence",
] as const);

export type ApiKeyAutomationRestrictedAction =
  (typeof API_KEY_AUTOMATION_RESTRICTED_ACTIONS)[number];

export type ApiKeyAutomationExecutionPolicy = Readonly<{
  object: "dashboard_api_key_automation_execution_policy";
  automated_execution_allowed: false;
  requires_explicit_operator_authorization: true;
  restricted_actions: typeof API_KEY_AUTOMATION_RESTRICTED_ACTIONS;
  next_operator_step: "Automation must stop until a human explicitly authorizes the concrete environment and operation.";
}>;

export function buildApiKeyAutomationExecutionPolicy(): ApiKeyAutomationExecutionPolicy {
  return Object.freeze({
    object: "dashboard_api_key_automation_execution_policy",
    automated_execution_allowed: false,
    requires_explicit_operator_authorization: true,
    restricted_actions: API_KEY_AUTOMATION_RESTRICTED_ACTIONS,
    next_operator_step:
      "Automation must stop until a human explicitly authorizes the concrete environment and operation.",
  });
}
