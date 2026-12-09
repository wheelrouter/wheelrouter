import { useCallback, useState, useEffect, useRef, useMemo } from 'react'
import { Check, ChevronDown, Filter, Search, Star, X } from 'lucide-react'
import { useI18n } from '#/lib/i18n'
import type { ChatGatewayModel } from '#/lib/chat/use-chat-completion'
import { emptyModelPickerFilters, filterPickerModels, groupPickerModels, pickerProvider, type ModelPickerMetadata } from './model-picker-filters'
import './model-picker.css'
import { ChatModelIcon } from './ChatModelIcon'
import { useModelPickerPins } from './use-model-picker-pins'

export type ModelPickerModalProps = {
  open: boolean;
  query: string;
  onQuery: (query: string) => void;
  results: ChatGatewayModel[];
  /** Unfiltered catalog keeps filter choices stable while searching. */
  allModels?: ChatGatewayModel[];
  /** Pins are only persisted when the caller supplies an account/workspace key. */
  storageKey?: string;
  metadata?: Readonly<Record<string, ModelPickerMetadata>>;
  freeOnly?: boolean;
  onFreeOnlyChange?: (freeOnly: boolean) => void;
  selectedModelIds: Set<string>;
  onPick: (modelId: string) => void;
  onClose: () => void;
  emptyLabel?: string;
  countLabel?: string;
};
const noMetadata: Readonly<Record<string, ModelPickerMetadata>> = {}

export function ModelPickerModal({ open, query, onQuery, results, allModels = results, storageKey, metadata = noMetadata, freeOnly, onFreeOnlyChange, selectedModelIds, onPick, onClose, emptyLabel, countLabel }: ModelPickerModalProps) {
  const { t, locale } = useI18n()
  const zh = locale.startsWith('zh')
  const text = { filters: t('chatPicker.filters'), input: t('chatPicker.input'), output: t('chatPicker.output'), provider: t('chatPicker.provider'), free: t('chatPicker.free'), hide: t('chatPicker.hide'), noAvailability: t('chatPicker.noAvailability'), unknownDate: t('chatPicker.unknownDate'), clear: t('chatPicker.clear'), close: t('chatPicker.close'), discoveryOnly: t('chatPicker.discoveryOnly') }
  const [expanded, setExpanded] = useState(false)
  const [pinnedExpanded, setPinnedExpanded] = useState(true)
  const [filters, setFilters] = useState(emptyModelPickerFilters)
  const panelRef = useRef<HTMLElement>(null)
  const restoringTriggerFocus = useRef(false)
  const pins = useModelPickerPins(storageKey)
  const pinFocus = useRef<string | null>(null)
  useEffect(() => {
    if (!pinFocus.current) return
    const target = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('[data-chat-model-pin]') ?? []).find((button) => button.dataset.chatModelPin === pinFocus.current && !button.closest('[hidden]'))
    target?.focus()
    pinFocus.current = null
  }, [pins.ids])
  const effectiveFilters = { ...filters, free: freeOnly ?? filters.free }
  const hasAvailability = Object.values(metadata).some((value) => typeof value.available === 'boolean')
  const visible = useMemo(() => filterPickerModels(results, { ...filters, free: freeOnly ?? filters.free }, metadata), [results, filters, freeOnly, metadata])
  const groups = useMemo(() => {
    const pinned = visible.filter((model) => pins.ids.includes(model.id))
    const dated = groupPickerModels(visible, metadata, zh ? 'zh-CN' : 'en-US', text.unknownDate)
    return pinned.length ? [{ key: 'pinned', label: `${t('chatPicker.pinned')} (${pinned.length})`, models: pinned }, ...dated] : dated
  }, [visible, metadata, zh, text.unknownDate, pins.ids, t])
  const inputs = [...new Set(allModels.flatMap((model) => model.capabilities.input))].sort()
  const outputs = [...new Set(allModels.flatMap((model) => model.capabilities.output))].sort()
  const providers = [...new Set(allModels.map(pickerProvider))].sort()
  const activeFilters = Boolean(filters.input || filters.output || filters.provider || effectiveFilters.free || (hasAvailability && !filters.hideUnavailable))
  const restoreTriggerFocus = useCallback(() => {
    const trigger = document.querySelector<HTMLButtonElement>('[data-chat-add-model-tab]')
    if (!trigger) return
    restoringTriggerFocus.current = true
    trigger.focus()
    restoringTriggerFocus.current = false
  }, [])
  const closeAndRestoreFocus = useCallback(() => {
    onClose()
    restoreTriggerFocus()
  }, [onClose, restoreTriggerFocus])
  const pickAndRestoreFocus = useCallback((modelId: string) => {
    onPick(modelId)
    restoreTriggerFocus()
  }, [onPick, restoreTriggerFocus])
  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target) && !(event.target instanceof Element && event.target.closest('[data-chat-add-model-tab],[data-chat-category-card]'))) onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeAndRestoreFocus()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', onKey) }
  }, [closeAndRestoreFocus, open, onClose])
  useEffect(() => { if (open && freeOnly) setExpanded(true) }, [open, freeOnly])
  if (!open) return null
  function setFree(next: boolean) { setFilters((current) => ({ ...current, free: next })); onFreeOnlyChange?.(next) }
  function clear() { setFilters(emptyModelPickerFilters()); onFreeOnlyChange?.(false); onQuery('') }
  const modalityLabel = (value: string) => {
    const translated = t(`chatPicker.modality.${value}`)
    return translated.startsWith('chatPicker.modality.') ? value : translated
  }
  function select(key: 'input' | 'output' | 'provider', label: string, values: string[]) {
    return <label className={`chat-picker-filter-select${filters[key] ? ' is-active' : ''}`}><select aria-label={label} value={filters[key]} onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))}><option value="">{label}</option>{values.map((value) => <option key={value} value={value}>{key === 'provider' ? value : modalityLabel(value)}</option>)}</select><ChevronDown size={13} aria-hidden="true"/></label>
  }
  return <section ref={panelRef} aria-label={t('chat.addModel')} className="chat-model-picker-panel chat-picker-compact" data-chat-model-picker="true" id="chat-model-picker" onBlur={(event) => {
    if (restoringTriggerFocus.current) return
    const nextTarget = event.relatedTarget
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return
    onClose()
  }} role="dialog">
    <div className="chat-picker-search-row"><label className="chat-model-picker-search" data-chat-model-picker-search="true"><Search size={16} aria-hidden="true"/><input autoFocus type="search" autoComplete="off" name="chat-model-search" aria-label={t('chat.modelPickerSearch')} onChange={(event) => onQuery(event.target.value)} placeholder={t('chatPicker.search')} value={query}/><span className="chat-model-picker-count" aria-live="polite">{countLabel ?? `${visible.length} ${t('chat.modelPickerModelsCount')}`}</span></label><button type="button" data-slot="chat-picker-button" className="chat-picker-filter-toggle" aria-label={text.filters} aria-expanded={expanded} aria-controls="chat-model-picker-filters" onClick={() => setExpanded(!expanded)}><Filter size={17}/>{activeFilters ? <i/> : null}</button><button type="button" data-slot="chat-picker-button" className="chat-picker-close" data-chat-model-picker-close="true" aria-label={text.close} onClick={closeAndRestoreFocus}><X size={17} aria-hidden="true"/></button></div>
    {expanded ? <div className="chat-picker-filters" id="chat-model-picker-filters">{select('input', text.input, inputs)}{select('output', text.output, outputs)}{select('provider', text.provider, providers)}<span className="chat-picker-filter-divider"/><button type="button" data-slot="chat-picker-button" aria-pressed={effectiveFilters.free} onClick={() => setFree(!effectiveFilters.free)}>{text.free}</button><button type="button" data-slot="chat-picker-button" aria-pressed={hasAvailability && filters.hideUnavailable} disabled={!hasAvailability} title={!hasAvailability ? text.noAvailability : undefined} onClick={() => setFilters((current) => ({ ...current, hideUnavailable: !current.hideUnavailable }))}>{text.hide}</button></div> : null}
    <div className="chat-model-picker-list" onKeyDown={(event) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-chat-model-picker-option]')).filter((button) => !button.disabled && !button.closest('[hidden]'))
      const current = rows.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      if (rows[next]) { event.preventDefault(); rows[next].focus() }
    }}>
      {!visible.length ? <div className="chat-model-picker-empty"><p>{emptyLabel ?? t('chat.modelPickerNoResults')}</p>{activeFilters || query ? <button type="button" data-slot="chat-picker-button" onClick={clear}>{text.clear}</button> : null}</div> : groups.map((group) => <div className="chat-picker-month-group" key={group.key}><h3>{group.key === 'pinned' ? <button type="button" data-slot="chat-picker-button" className="chat-picker-pinned-heading" aria-expanded={pinnedExpanded} aria-controls="chat-picker-pinned-models" onClick={() => setPinnedExpanded(!pinnedExpanded)}><ChevronDown size={14} aria-hidden="true"/>{group.label}</button> : group.label}</h3><div id={group.key === 'pinned' ? 'chat-picker-pinned-models' : undefined} hidden={group.key === 'pinned' && !pinnedExpanded}>{group.models.map((model) => { const discoveryOnly = metadata[model.id]?.discoveryOnly === true; return <div className={`chat-picker-model-row${discoveryOnly ? ' is-discovery-only' : ''}`} key={model.id}><button className={`chat-model-picker-row${selectedModelIds.has(model.id) ? ' selected' : ''}`} data-chat-model-picker-option={model.id} data-chat-model-picker-selected={selectedModelIds.has(model.id) ? 'true' : 'false'} type="button" disabled={discoveryOnly} onClick={() => pickAndRestoreFocus(model.id)} title={model.id}><ChatModelIcon model={model} iconUrl={metadata[model.id]?.iconUrl}/><span className="chat-model-picker-row-name">{model.name}</span>{discoveryOnly ? <span className="chat-model-picker-discovery-badge">{text.discoveryOnly}</span> : null}{selectedModelIds.has(model.id) ? <Check size={14} className="chat-model-picker-row-check"/> : null}</button><button type="button" data-slot="chat-picker-button" className="chat-picker-pin" data-chat-model-pin={model.id} aria-label={`${t(pins.ids.includes(model.id) ? 'chatPicker.unpin' : 'chatPicker.pin')} ${model.name}`} aria-pressed={pins.ids.includes(model.id)} title={t(pins.ids.includes(model.id) ? 'chatPicker.unpin' : 'chatPicker.pin')} onClick={(event) => { event.stopPropagation(); pinFocus.current = model.id; pins.toggle(model.id) }}><Star size={15} fill={pins.ids.includes(model.id) ? 'currentColor' : 'none'}/></button></div>})}</div></div>)}
    </div>
  </section>
}
