import type { GatewayModel, ModelInputModality } from './ai/models'
import { openAIError } from './openai-compatible'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

/** Local bounds that must be proved before a managed native request can be
 * reserved or dispatched. Native group policy remains an additional guard. */
export function validateManagedCoreInferencePolicy(input: {
  body: Record<string, unknown>
  config: ManagedCoreConfig
  estimatedCostMicroUsd: number
  estimatedTokens: number
  model: GatewayModel
}): Response | null {
  const { body, config, model } = input
  if (model.provider !== 'openai' || !model.capabilities.output.includes('text') ||
      (Array.isArray(body.models) && body.models.length > 1) ||
      body.provider || body.plugins || body.route || body.transforms || body.cache) {
    return openAIError('This native account supports its configured OpenAI group without frontend routing overrides.',
      400, 'managed_core_unsupported_routing')
  }
  if (Array.isArray(body.modalities) &&
      (body.modalities.length !== 1 || body.modalities[0] !== 'text')) {
    return openAIError('Managed text inference supports text output only.', 400,
      'managed_core_output_modality_not_allowed', 'invalid_request_error', 'modalities')
  }
  const requestedInputs = collectRequestedInputModalities(body)
  const unsupportedInput = [...requestedInputs].find(modality => !model.capabilities.input.includes(modality))
  if (unsupportedInput) {
    return openAIError(`The requested model does not support ${unsupportedInput} input.`, 400,
      'managed_core_input_modality_not_allowed', 'invalid_request_error', 'input')
  }
  if (!Number.isSafeInteger(input.estimatedTokens) || input.estimatedTokens < 1 ||
      input.estimatedTokens > model.capabilities.contextWindow) {
    return openAIError('This request exceeds the configured model context window.', 400,
      'managed_core_context_window_exceeded', 'invalid_request_error')
  }
  if (!Number.isSafeInteger(input.estimatedCostMicroUsd) || input.estimatedCostMicroUsd < 0 ||
      input.estimatedCostMicroUsd > config.maxRequestCostMicroUsd) {
    return openAIError('This request exceeds the managed gateway cost ceiling.', 403,
      'managed_core_request_cost_limit', 'permission_error')
  }
  return null
}

function collectRequestedInputModalities(value: unknown, found = new Set<ModelInputModality>()) {
  if (Array.isArray(value)) {
    for (const item of value) collectRequestedInputModalities(item, found)
    return found
  }
  if (!value || typeof value !== 'object') return found
  const record = value as Record<string, unknown>
  if (record.type === 'image_url' || record.type === 'input_image') found.add('image')
  if (record.type === 'file' || record.type === 'input_file') found.add('file')
  if (record.type === 'input_audio' || record.type === 'input_video' || record.type === 'video_url') {
    // The implemented managed text adapter cannot prove these media contracts.
    found.add('file')
  }
  for (const item of Object.values(record)) collectRequestedInputModalities(item, found)
  return found
}
