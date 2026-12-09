import brands from './model-brand-icons.json'
import './chat-model-icon.css'

export type ChatModelIdentity = { id: string; ownedBy?: string; provider?: string; upstreamModel?: string; iconUrl?: string }
const aliases: Record<string, string> = { gemini: 'google', 'google-ai-studio': 'google', 'google-vertex': 'google', 'meta-llama': 'meta', mistralai: 'mistral', 'x-ai': 'xai', zai: 'z-ai' }
const icons: Readonly<Record<string, string>> = brands.icons
function brandFromId(id: string) {
  const parts = id.replace(/^~/, '').split('/')
  return parts[0] === 'openrouter' && parts.length > 2 ? parts[1] : parts[0]
}
function candidateBrands(model: ChatModelIdentity) {
  return [model.ownedBy, model.upstreamModel ? brandFromId(model.upstreamModel) : undefined, brandFromId(model.id), model.provider].filter((value): value is string => Boolean(value)).map((value) => aliases[value.toLowerCase()] ?? value.toLowerCase())
}
function safeImageUrl(value: string | undefined) {
  if (!value) return undefined
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try { return new URL(value).protocol === 'https:' ? value : undefined } catch { return undefined }
}
/** Uses observed official assets; unsupported brands receive a neutral monogram. */
export function getChatModelIconUrl(model: ChatModelIdentity, overrideUrl?: string): string | undefined {
  return safeImageUrl(overrideUrl) ?? safeImageUrl(model.iconUrl) ?? candidateBrands(model).map((brand) => icons[brand]).find(Boolean)
}
export function ChatModelIcon({ model, iconUrl, size = 18, className = '' }: { model: ChatModelIdentity; iconUrl?: string; size?: number; className?: string }) {
  const url = getChatModelIconUrl(model, iconUrl)
  const brand = candidateBrands(model).find((value) => value !== 'openrouter') ?? 'AI'
  return <span className={`chat-model-brand-icon ${className}`} style={{ width: size, height: size }} aria-hidden="true"><span>{brand.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()}</span>{url ? <img key={url} src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true }}/>: null}</span>
}
