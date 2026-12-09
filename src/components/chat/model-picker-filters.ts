import type { ChatGatewayModel } from '#/lib/chat/use-chat-completion'
import { isFreeChatModel } from '#/lib/chat/error-presentation'

export type ModelPickerMetadata = {
  createdAt?: number | string
  available?: boolean
  discoveryOnly?: boolean
  iconUrl?: string
}
export type ModelPickerFilters = { input: string; output: string; provider: string; free: boolean; hideUnavailable: boolean }
export const emptyModelPickerFilters = (): ModelPickerFilters => ({ input: '', output: '', provider: '', free: false, hideUnavailable: true })
export function pickerProvider(model: ChatGatewayModel): string {
  return model.ownedBy || model.provider
}
export function filterPickerModels(models: ChatGatewayModel[], filters: ModelPickerFilters, metadata: Readonly<Record<string, ModelPickerMetadata>>) {
  return models.filter((model) =>
    (!filters.input || model.capabilities.input.some((value) => value === filters.input)) &&
    (!filters.output || model.capabilities.output.some((value) => value === filters.output)) &&
    (!filters.provider || pickerProvider(model) === filters.provider) &&
    (!filters.free || isFreeChatModel(model)) &&
    (!filters.hideUnavailable || metadata[model.id]?.available !== false),
  )
}
export function pickerCreatedTime(value: ModelPickerMetadata['createdAt']): number | null {
  if (value === undefined) return null
  const parsed = typeof value === 'number' ? value > 0 && value < 1e12 ? value * 1000 : value : Date.parse(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}
export function groupPickerModels(models: ChatGatewayModel[], metadata: Readonly<Record<string, ModelPickerMetadata>>, locale: string, unknownLabel: string) {
  const sorted = [...models].sort((a, b) => (pickerCreatedTime(metadata[b.id]?.createdAt) ?? 0) - (pickerCreatedTime(metadata[a.id]?.createdAt) ?? 0))
  const groups = new Map<string, { key: string; label: string; models: ChatGatewayModel[] }>()
  for (const model of sorted) {
    const timestamp = pickerCreatedTime(metadata[model.id]?.createdAt)
    const date = timestamp ? new Date(timestamp) : null
    const key = date ? `${date.getUTCFullYear()}-${date.getUTCMonth()}` : 'undated'
    if (!groups.has(key)) groups.set(key, { key, label: date ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date) : unknownLabel, models: [] })
    groups.get(key)!.models.push(model)
  }
  return [...groups.values()]
}
