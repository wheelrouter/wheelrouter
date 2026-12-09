export type ChatModelInstance = { id: string; modelId: string }

/** Legacy rooms use the canonical ID as their first instance identity. */
export function getModelInstances(room: {
  modelIds: string[]
  modelInstances?: ChatModelInstance[]
}): ChatModelInstance[] {
  return room.modelInstances ?? room.modelIds.map((modelId) => ({ id: modelId, modelId }))
}

/** Explicit metadata must describe exactly the same canonical selections. */
export function parseModelInstances(value: unknown, modelIds: string[]): ChatModelInstance[] | undefined | null {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 4) return null
  const ids = new Set<string>()
  const instances: ChatModelInstance[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const { id, modelId } = item as Record<string, unknown>
    if (typeof id !== 'string' || !id.trim() || id.length > 160 ||
        typeof modelId !== 'string' || !modelId.trim() || modelId.length > 160 || ids.has(id.trim())) return null
    ids.add(id.trim())
    instances.push({ id: id.trim(), modelId: modelId.trim() })
  }
  const canonical = [...new Set(instances.map((instance) => instance.modelId))]
  if (canonical.length !== modelIds.length || canonical.some((id, index) => id !== modelIds[index])) return null
  return instances
}

export function modelInstanceKey(message: { modelId?: string; modelInstanceId?: string }): string | undefined {
  return message.modelInstanceId ?? message.modelId
}
