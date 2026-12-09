export type ChatToolCall = {
  function: {
    arguments: string
    name: string
  }
  id: string
  index: number
  type: 'function'
}

export function normalizeChatToolCalls(value: unknown): Array<ChatToolCall> {
  if (!Array.isArray(value)) {
    return []
  }

  return value.flatMap((item, position) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return []
    }

    const record = item as Record<string, unknown>
    const fn =
      record.function &&
      typeof record.function === 'object' &&
      !Array.isArray(record.function)
        ? (record.function as Record<string, unknown>)
        : null
    const id =
      typeof record.id === 'string' ? record.id.trim().slice(0, 240) : ''
    const name =
      typeof fn?.name === 'string' ? fn.name.trim().slice(0, 240) : ''
    const argumentsValue =
      typeof fn?.arguments === 'string' ? fn.arguments.slice(0, 16_000) : ''

    if (!id || !name) {
      return []
    }

    return [
      {
        function: {
          arguments: argumentsValue,
          name,
        },
        id,
        index:
          typeof record.index === 'number' && Number.isInteger(record.index)
            ? record.index
            : position,
        type: 'function' as const,
      },
    ]
  })
}
