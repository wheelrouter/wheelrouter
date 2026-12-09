const DEFAULT_MIDDLE_OUT_MAX_MESSAGES = 64

export type ChatTransformResult = {
  appliedTransforms: Array<string>
  body: Record<string, unknown>
}

export function applyChatRequestTransforms(
  body: Record<string, unknown>,
): ChatTransformResult {
  const transforms = readTransforms(body.transforms)

  if (!transforms.includes('middle-out')) {
    return { appliedTransforms: [], body }
  }

  return applyMiddleOutTransform(body)
}

export function readTransforms(input: unknown) {
  if (!Array.isArray(input)) {
    return []
  }

  return input.filter((item): item is 'middle-out' => item === 'middle-out')
}

export function readUnsupportedTransforms(input: unknown) {
  if (!Array.isArray(input)) {
    return []
  }

  return input.filter((item) => item !== 'middle-out')
}

function applyMiddleOutTransform(
  body: Record<string, unknown>,
): ChatTransformResult {
  if (!Array.isArray(body.messages)) {
    return { appliedTransforms: ['middle-out'], body }
  }

  const maxMessages = readMiddleOutMaxMessages()

  if (body.messages.length <= maxMessages) {
    return { appliedTransforms: ['middle-out'], body }
  }

  const messages = body.messages
  const leading = messages[0] ?? null
  const remainingSlots = Math.max(0, maxMessages - (leading ? 1 : 0))
  const trailing = remainingSlots > 0 ? messages.slice(-remainingSlots) : []

  // This is a conservative message-level version of OpenRouter's middle-out
  // intent: preserve the initial instruction/context and the most recent turns,
  // dropping the least actionable middle history before provider forwarding.
  return {
    appliedTransforms: ['middle-out'],
    body: {
      ...body,
      messages: leading ? [leading, ...trailing] : trailing,
    },
  }
}

function readMiddleOutMaxMessages() {
  const value = Number(process.env.AI_GATEWAY_MIDDLE_OUT_MAX_MESSAGES)

  return Number.isInteger(value) && value >= 2
    ? value
    : DEFAULT_MIDDLE_OUT_MAX_MESSAGES
}
