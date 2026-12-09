import { useCallback, useState } from 'react'

export type AdvancedParams = {
  temperature: number
  topP: number
  maxTokens: number
  /** OpenAI frequency_penalty. 0 = provider default (omitted from request). */
  frequencyPenalty: number
  /** OpenAI presence_penalty. 0 = provider default (omitted from request). */
  presencePenalty: number
  /** OpenAI seed. null = unset (omitted from request). */
  seed: number | null
  /** Stop sequences, comma-or-newline separated. Empty string = none. */
  stop: string
  /** Optional per-conversation custom system prompt. Empty string = none. */
  systemPrompt: string
}

const defaults: AdvancedParams = {
  temperature: 1,
  topP: 1,
  maxTokens: 768,
  frequencyPenalty: 0,
  presencePenalty: 0,
  seed: null,
  stop: '',
  systemPrompt: '',
}

export function useAdvancedParams(): {
  params: AdvancedParams
  setParam: (
    key: 'temperature' | 'topP' | 'maxTokens' | 'frequencyPenalty' | 'presencePenalty',
    value: number,
  ) => void
  setSeed: (value: number | null) => void
  setStop: (value: string) => void
  setSystemPrompt: (value: string) => void
  reset: () => void
} {
  const [params, setParams] = useState<AdvancedParams>(defaults)

  const setParam = useCallback(
    (
      key: 'temperature' | 'topP' | 'maxTokens' | 'frequencyPenalty' | 'presencePenalty',
      value: number,
    ) => {
      setParams((current) => ({ ...current, [key]: value }))
    },
    [],
  )

  const setSeed = useCallback((value: number | null) => {
    setParams((current) => ({ ...current, seed: value }))
  }, [])

  const setStop = useCallback((value: string) => {
    setParams((current) => ({ ...current, stop: value }))
  }, [])

  const setSystemPrompt = useCallback((value: string) => {
    setParams((current) => ({ ...current, systemPrompt: value }))
  }, [])

  const reset = useCallback(() => {
    setParams(defaults)
  }, [])

  return { params, setParam, setSeed, setStop, setSystemPrompt, reset }
}
