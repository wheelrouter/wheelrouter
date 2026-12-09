import { createFileRoute, Link, useRouterState } from '@tanstack/react-router'
import { createClientOnlyFn } from '@tanstack/react-start'
import {
  ArrowUp,
  BookOpen,
  SlidersHorizontal,
  Gauge,
  GitBranch,
  ListFilter,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { authClient } from '#/lib/auth-client'
import { ChatModelIcon } from '#/components/chat/ChatModelIcon'
import { FusionSidebar } from '#/components/fusion/FusionSidebar'
import { FusionModelPicker } from '#/components/fusion/FusionModelPicker'
import fusionReferenceCss from '#/components/fusion/fusion-reference.css?url'

import { gatewayModels } from '#/lib/ai/models'
import {
  readFusionResponseEvidence,
  sumFusionMeasuredCostMicroUsd,
  type FusionResponseEvidence,
} from '#/lib/fusion/response-evidence'
import {
  createFusionRunHistory as createFusionRunHistoryClient,
  listFusionRunHistory as listFusionRunHistoryClient,
  type FusionRunHistoryRecord,
} from '#/lib/fusion/fusion-run-history.client'
import { runFusionOrchestration } from '#/lib/fusion/run-fusion'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyPlaygroundSearch,
} from '#/lib/public-route-search'

// Effects and event handlers still belong to the SSR import graph until Start
// removes their explicitly client-only transport implementations.
const listFusionRunHistory = createClientOnlyFn(
  (...args: Parameters<typeof listFusionRunHistoryClient>) => listFusionRunHistoryClient(...args),
)
const createFusionRunHistory = createClientOnlyFn(
  (...args: Parameters<typeof createFusionRunHistoryClient>) => createFusionRunHistoryClient(...args),
)

export const Route = createFileRoute('/fusion')({
  head: () => ({
    links: [
      { rel: 'stylesheet', href: fusionReferenceCss },
      { href: '/fusion', rel: 'canonical' },
      ...createLocaleAlternateLinks('/fusion'),
      { href: '/playground', rel: 'related' },
      { href: '/compare', rel: 'related' },
      { href: '/docs', rel: 'help' },
      {
        href: '/openapi.json',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI JSON',
        type: 'application/json',
      },
      {
        href: '/openapi.yaml',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI YAML',
        type: 'application/yaml',
      },
    ],
    meta: [
      { title: 'Model Fusion | WheelRouter' },
      {
        name: 'description',
        content:
          'Run multiple AI models in parallel and synthesize their answers, with measured usage and failure recovery.',
      },
      { property: 'og:title', content: 'Model Fusion | WheelRouter' },
      {
        property: 'og:description',
        content:
          'Compare candidate answers and synthesize a result using your WheelRouter session.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: '/fusion' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: 'Model Fusion | WheelRouter' },
      {
        name: 'twitter:description',
        content:
          'Run a prompt across multiple models and synthesize their answers with WheelRouter.',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'Model Fusion | WheelRouter',
          url: '/fusion',
          description:
            'Run multiple AI models in parallel and synthesize their answers, with measured usage and failure recovery.',
          about: [
            'parallel model inference',
            'response synthesis',
            'measured model usage',
            'failure recovery',
          ],
        }),
      },
    ],
  }),
  component: FusionPage,
})

// ---- Model Fusion playground (mixture-of-agents) -------------------------
// One prompt fans out to N candidate models in parallel; a chosen "fuser" model
// then synthesizes their answers into a single best result. Reuses the same
// first-party cookie session path as Chat (non-streaming here to keep the
// fan-out + fuse step simple). API credentials remain server-side.

const FUSION_COPY = {
  en: {
    eyebrow: 'Beta',
    title: 'Model Fusion',
    subtitle: 'Run multiple models side-by-side, then fuse them into the best result.',
    presets: { quality: 'Quality', budget: 'Budget', fast: 'Fast', custom: 'Custom' },
    addModel: '+ Add model',
    fuseWith: 'Synthesizer',
    placeholder: 'Ask anything…',
    run: 'Run fusion',
    running: 'Running…',
    candidates: 'Candidate answers',
    fused: 'Fused answer',
    empty: 'Pick a few models and ask a question to see them fused.',
    failed: 'Request failed',
    allFailed: 'Every candidate failed — check model access, provider credentials, and billing before retrying.',
    pending: 'Thinking…',
    needPrompt: 'Enter a prompt first.',
    costKicker: 'Cost and recovery',
    estimateLabel: 'Estimated max run cost',
    selectedLabel: 'Selected models',
    fuserLabel: 'Fuser',
    recoveryBody:
      'If Fusion fails, test one model in Playground, confirm API keys and credits in Workspaces, then retry with fewer candidates.',
    openPlayground: 'Test in Playground',
    openWorkspaces: 'Open Workspaces',
    openDocs: 'Read Fusion docs',
    recoveryAuth: 'Sign in again or refresh the session before retrying Fusion.',
    recoveryCredits: 'Add credits or enable auto top-up before retrying Fusion.',
    recoveryModel: 'Pick a model from the local catalog or test it alone in Playground.',
    recoveryProvider: 'Retry with fewer candidates or switch to a provider with a healthy local key.',
    recoveryRateLimit: 'Reduce candidates, wait briefly, then retry the Fusion run.',
    recoveryUnknown: 'Open Playground with one model to isolate the failing route.',
    summaryTitle: 'Run summary',
    summarySuccessful: 'Successful candidates',
    summaryFailed: 'Failed candidates',
    summaryFuser: 'Fuser',
    summaryEstimate: 'Estimated max cost',
    summaryMeasuredCost: 'Measured run cost',
    summaryMeasuredCostPartial: 'Partial',
    summarySuccessfulCost: 'Successful route cost',
    summaryFailedCost: 'Failed route cost',
    summaryFuserCost: 'Fuser cost',
    judgeDegraded:
      'Judge synthesis failed. Candidate answers remain available; retry the judge when the route recovers.',
    evidenceGeneration: 'Generation',
    evidenceProvider: 'Provider',
    evidenceRequest: 'Request',
    evidenceStatus: 'Status',
    evidenceTokens: 'Tokens',
    evidenceMeasuredCost: 'Measured cost',
    judgeAnalysisTitle: 'Judge analysis',
    judgeConsensus: 'Consensus',
    judgeContradictions: 'Contradictions',
    judgeCoverageGaps: 'Coverage gaps',
    judgeUniqueInsights: 'Unique insights',
    judgeBlindSpots: 'Blind spots',
    copySummary: 'Copy sanitized summary',
    copiedSummary: 'Copied summary',
    copySummaryFailed: 'Unable to copy summary.',
    failureBreakdownTitle: 'Failure reasons',
    failureBreakdownEmpty: 'No candidate failures to summarize.',
    failureBreakdownCost: 'Estimated failed cost',
    failureBreakdownPriority: 'Priority',
    failureBreakdownNextFix: 'Next fix',
    copyFailureHandoff: 'Copy failure handoff',
    copiedFailureHandoff: 'Copied failure handoff',
    copyFailureHandoffFailed: 'Unable to copy failure handoff.',
    copyFailureRouteHandoff: 'Copy route handoff',
    copiedFailureRouteHandoff: 'Copied route handoff',
    copyFailureRouteHandoffFailed: 'Unable to copy route handoff.',
    failureHandoffApiKeys: 'Sign in',
    failureHandoffBilling: 'Dashboard billing',
    failureHandoffModels: 'Models filtered by sample model',
    failureHandoffProviders: 'Providers filtered by sample provider',
    failureHandoffPlayground: 'Playground with sample route',
    failureHandoffWorkspaces: 'Open Dashboard Workspaces',
    failureHandoffDocsRecovery: 'Open Docs recovery',
    failureKinds: {
      auth: 'Authentication session',
      credits: 'Credits / billing',
      model: 'Model not found',
      provider: 'Provider unavailable',
      rate_limit: 'Rate limited',
      unknown: 'Unknown',
    },
    failureActions: {
      auth: 'Sign in again',
      credits: 'Open billing',
      model: 'Open models',
      provider: 'Open providers',
      rate_limit: 'Retry in Playground',
      unknown: 'Debug in Playground',
    },
    failureNextFixes: {
      auth: 'Sign in again, then rerun Fusion from the refreshed session.',
      credits: 'Add billing credits or enable top-up, then replay the same candidates.',
      model: 'Replace the sample model with one from the live catalog.',
      provider: 'Switch the sample provider or retry with a healthier candidate set.',
      rate_limit: 'Reduce candidates or wait for the route limit window to reset.',
      unknown: 'Open the sample route in Playground and inspect the raw failure.',
    },
    preflightTitle: 'Preflight checklist',
    preflightCandidates: 'At least two candidate models',
    preflightCandidatesReady: 'Ready for fan-out',
    preflightCandidatesBlocked: 'Add another candidate model',
    preflightFuser: 'Fuser is selected',
    preflightFuserReady: 'Synthesizer is selected',
    preflightFuserBlocked: 'Choose a valid synthesizer model',
    preflightPrompt: 'Prompt is ready',
    preflightPromptReady: 'Prompt will be sent to every candidate',
    preflightPromptBlocked: 'Enter a prompt before running Fusion',
    preflightCost: 'Cost estimate is visible',
    preflightCostReady: 'Review the estimated max run cost before retrying',
    configTitle: 'Run configuration',
    configPreset: 'Preset',
    configCandidateModels: 'Candidate models',
    configFuserIncluded: 'Synthesizer available',
    configRecovery: 'Recovery handoff',
    configRecoveryReady: 'Playground, Workspaces, and Docs links are ready',
    configYes: 'Yes',
    configNo: 'No',
    costBreakdownTitle: 'Per-model estimate',
    costBreakdownCandidate: 'Candidate',
    costBreakdownFuser: 'Fuser',
    costBreakdownProvider: 'Provider',
    costBreakdownEstimatedCost: 'Estimated cost',
    runBlockedCandidates: 'Add at least two candidate models before running Fusion.',
    runBlockedFuser: 'Choose a valid synthesizer model.',
    runBlockedPrompt: 'Enter a prompt before running Fusion.',
    runBlockedRunning: 'Fusion is already running.',
  },
  zh: {
    eyebrow: 'Beta',
    title: '模型融合',
    subtitle: '让多个模型并行作答，再融合成最优答案。',
    presets: { quality: '高质量', budget: '经济', fast: '快速', custom: '自定义' },
    addModel: '+ 添加模型',
    fuseWith: '合成模型',
    placeholder: '问点什么…',
    run: '开始融合',
    running: '运行中…',
    candidates: '候选答案',
    fused: '融合答案',
    empty: '选几个模型并提问，即可看到融合结果。',
    failed: '请求失败',
    allFailed: '所有候选都失败了——请检查模型权限、服务商凭据与计费状态后重试。',
    pending: '思考中…',
    needPrompt: '请先输入提示词。',
    costKicker: '成本与恢复',
    estimateLabel: '单次运行最高估算',
    selectedLabel: '已选模型',
    fuserLabel: '融合模型',
    recoveryBody:
      '如果 Fusion 失败，先在 Playground 单测一个模型，再到 Workspaces 确认 API Key 和 Credits，最后减少候选模型重试。',
    openPlayground: '去 Playground 测试',
    openWorkspaces: '打开 Workspaces',
    openDocs: '阅读 Fusion 文档',
    recoveryAuth: '重新登录或刷新会话后，再重试 Fusion。',
    recoveryCredits: '先充值或启用自动充值，再重试 Fusion。',
    recoveryModel: '从本地 catalog 选择模型，或先在 Playground 单测。',
    recoveryProvider: '减少候选模型，或切到本地 Key 健康的 Provider。',
    recoveryRateLimit: '减少候选模型，稍等后再重试 Fusion。',
    recoveryUnknown: '先用单模型打开 Playground，隔离具体失败路由。',
    summaryTitle: '运行摘要',
    summarySuccessful: '成功候选',
    summaryFailed: '失败候选',
    summaryFuser: '融合模型',
    summaryEstimate: '最高成本估算',
    summaryMeasuredCost: '运行实测成本',
    summaryMeasuredCostPartial: '不完整',
    summarySuccessfulCost: '成功路由成本',
    summaryFailedCost: '失败路由成本',
    summaryFuserCost: '融合成本',
    judgeDegraded: 'Judge 合成失败，候选答案仍可用；路由恢复后可重试 Judge。',
    evidenceGeneration: 'Generation',
    evidenceProvider: 'Provider',
    evidenceRequest: 'Request',
    evidenceStatus: '状态',
    evidenceTokens: 'Tokens',
    evidenceMeasuredCost: '实测成本',
    judgeAnalysisTitle: 'Judge 分析',
    judgeConsensus: '共识',
    judgeContradictions: '矛盾',
    judgeCoverageGaps: '覆盖缺口',
    judgeUniqueInsights: '独特信号',
    judgeBlindSpots: '盲点',
    copySummary: '复制脱敏摘要',
    copiedSummary: '已复制摘要',
    copySummaryFailed: '无法复制摘要。',
    failureBreakdownTitle: '失败原因',
    failureBreakdownEmpty: '没有候选失败需要汇总。',
    failureBreakdownCost: '失败成本估算',
    failureBreakdownPriority: '优先级',
    failureBreakdownNextFix: '下一步修复',
    copyFailureHandoff: '复制失败交接',
    copiedFailureHandoff: '已复制失败交接',
    copyFailureHandoffFailed: '无法复制失败交接。',
    copyFailureRouteHandoff: '复制路由交接',
    copiedFailureRouteHandoff: '已复制路由交接',
    copyFailureRouteHandoffFailed: '无法复制路由交接。',
    failureHandoffApiKeys: '重新登录',
    failureHandoffBilling: 'Dashboard Billing',
    failureHandoffModels: '按样例模型筛选 Models',
    failureHandoffProviders: '按样例 Provider 筛选 Providers',
    failureHandoffPlayground: '带样例路由打开 Playground',
    failureHandoffWorkspaces: '打开 Dashboard Workspaces',
    failureHandoffDocsRecovery: '打开 Docs 恢复指南',
    failureKinds: {
      auth: '登录会话',
      credits: '余额 / 计费',
      model: '模型不存在',
      provider: 'Provider 不可用',
      rate_limit: '限流',
      unknown: '未知',
    },
    failureActions: {
      auth: '重新登录',
      credits: '打开 Billing',
      model: '查看 Models',
      provider: '查看 Providers',
      rate_limit: '去 Playground 重试',
      unknown: '去 Playground 排查',
    },
    failureNextFixes: {
      auth: '重新登录并刷新会话后，再重跑 Fusion。',
      credits: '先补充 Billing credits 或开启充值，再回放同一组候选。',
      model: '用实时模型目录里的可用模型替换样例模型。',
      provider: '切换样例 Provider，或用更健康的候选组合重试。',
      rate_limit: '减少候选模型，或等待路由限流窗口恢复。',
      unknown: '在 Playground 打开样例路由，查看原始失败信息。',
    },
    preflightTitle: '运行前检查',
    preflightCandidates: '至少两个候选模型',
    preflightCandidatesReady: '可以并行 fan-out',
    preflightCandidatesBlocked: '请再添加一个候选模型',
    preflightFuser: '已选择融合模型',
    preflightFuserReady: '已选择合成模型',
    preflightFuserBlocked: '请选择有效的合成模型',
    preflightPrompt: '提示词已准备',
    preflightPromptReady: '提示词会发送给所有候选模型',
    preflightPromptBlocked: '运行 Fusion 前请先输入提示词',
    preflightCost: '成本估算可见',
    preflightCostReady: '重试前请先查看最高运行成本估算',
    configTitle: '运行配置',
    configPreset: '预设',
    configCandidateModels: '候选模型',
    configFuserIncluded: '合成模型可用',
    configRecovery: '恢复入口',
    configRecoveryReady: 'Playground、Workspaces 和 Docs 入口已准备',
    configYes: '是',
    configNo: '否',
    costBreakdownTitle: '单模型估算',
    costBreakdownCandidate: '候选',
    costBreakdownFuser: '融合',
    costBreakdownProvider: 'Provider',
    costBreakdownEstimatedCost: '预估成本',
    runBlockedCandidates: '运行 Fusion 前请至少添加两个候选模型。',
    runBlockedFuser: '请选择有效的合成模型。',
    runBlockedPrompt: '运行 Fusion 前请先输入提示词。',
    runBlockedRunning: 'Fusion 正在运行。',
  },
} as const

type FusionRecoveryKind =
  | 'auth'
  | 'credits'
  | 'model'
  | 'provider'
  | 'rate_limit'
  | 'unknown'

const fusionModels = gatewayModels.filter(model => model.capabilities.output.some(output => output === 'text'))

function presetModelIds(preset: 'quality' | 'budget' | 'fast'): Array<string> {
  if (preset === 'budget') {
    return [...fusionModels]
      .sort((a, b) => a.pricing.inputPerMillionUsd - b.pricing.inputPerMillionUsd)
      .slice(0, 3)
      .map((m) => m.id)
  }
  const category = preset === 'quality' ? 'reasoning' : 'fast'
  const matched = fusionModels
    .filter((m) => (m.categories as ReadonlyArray<string>).includes(category))
    .slice(0, 3)
    .map((m) => m.id)
  return matched.length > 0 ? matched : fusionModels.slice(0, 3).map((m) => m.id)
}

function defaultFuserId(selected: Array<string>): string {
  // A default selection is not evidence of configured credentials or access.
  return (
    selected.find((id) => id.includes('gemini')) ??
    selected[0] ??
    ''
  )
}

type CandidateState = {
  model: string
  content: string
  evidence: FusionResponseEvidence | null
  error: string | null
  pending: boolean
  recovery: {
    body: string
    kind: FusionRecoveryKind
  } | null
}

export function FusionPage() {
  const { data: session } = authClient.useSession()
  const search = useRouterState({ select: state => state.location.searchStr })
  const workspaceId = new URLSearchParams(search).get('workspace_id')
  return <FusionWorkspace key={JSON.stringify([session?.user.id ?? null, workspaceId])} workspaceId={workspaceId} />
}

export function FusionWorkspace({ workspaceId = null }: { workspaceId?: string | null } = {}) {
  const { data: session } = authClient.useSession()
  const { locale, t } = useI18n()
  const c = FUSION_COPY[locale.startsWith('zh') ? 'zh' : 'en']

  const zh = locale.startsWith('zh')
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    const viewport = window.matchMedia('(max-width: 900px)')
    const update = () => setCollapsed(viewport.matches)
    update(); viewport.addEventListener?.('change', update)
    return () => viewport.removeEventListener?.('change', update)
  }, [])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [costOpen, setCostOpen] = useState(false)
  const [history, setHistory] = useState<Array<FusionRunHistoryRecord>>([])
  const [historyStorage, setHistoryStorage] = useState<
    'account' | 'loading' | 'session'
  >('session')
  const [activeRun, setActiveRun] = useState<string | null>(null)
  const mounted = useRef(true)
  const historyRevision = useRef(0)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (!session?.user.id) {
      setHistory([])
      setHistoryStorage('session')
      return
    }

    const controller = new AbortController()
    const revision = historyRevision.current
    setHistoryStorage('loading')
    void listFusionRunHistory({ signal: controller.signal, workspaceId })
      .then((runs) => {
        if (
          !mounted.current ||
          controller.signal.aborted ||
          historyRevision.current !== revision
        ) return
        setHistory(runs)
        setHistoryStorage('account')
      })
      .catch(() => {
        if (!mounted.current || controller.signal.aborted) return
        setHistoryStorage('session')
      })
    return () => controller.abort()
  }, [session?.user.id, workspaceId])

  const [selected, setSelected] = useState<Array<string>>(() => presetModelIds('quality'))
  const [fuser, setFuser] = useState<string>(() => defaultFuserId(presetModelIds('quality')))
  const [activePreset, setActivePreset] = useState<'quality' | 'budget' | 'fast' | 'custom'>('quality')
  const [prompt, setPrompt] = useState('')
  const [running, setRunning] = useState(false)
  const [candidates, setCandidates] = useState<Array<CandidateState>>([])
  const [fused, setFused] = useState<CandidateState | null>(null)
  const [degradationReason, setDegradationReason] = useState<
    'judge_failed' | null
  >(null)
  const [summaryCopied, setSummaryCopied] = useState(false)
  const [summaryCopyError, setSummaryCopyError] = useState<string | null>(null)
  const [failureHandoffCopied, setFailureHandoffCopied] = useState(false)
  const [failureHandoffCopyError, setFailureHandoffCopyError] = useState<string | null>(null)
  const [failureRouteHandoffCopiedKind, setFailureRouteHandoffCopiedKind] =
    useState<FusionRecoveryKind | null>(null)
  const [failureRouteHandoffCopyError, setFailureRouteHandoffCopyError] = useState<
    string | null
  >(null)

  const modelName = useMemo(() => {
    const map = new Map(gatewayModels.map((m) => [m.id, m.name]))
    return (id: string) => map.get(id) ?? id
  }, [])
  const costBreakdownItems = useMemo(
    () => buildFusionCostBreakdownItems({ fuser, prompt, selected }),
    [fuser, prompt, selected],
  )
  const estimatedRunCostUsd = useMemo(
    () => estimateFusionRunCostUsd({ fuser, prompt, selected }),
    [fuser, prompt, selected],
  )
  const runSummary = useMemo(
    () =>
      buildFusionRunSummary({
        candidates,
        costBreakdownItems,
        estimatedRunCostUsd,
        fused,
        fuserLabel: modelName(fuser),
      }),
    [candidates, costBreakdownItems, estimatedRunCostUsd, fused, fuser, modelName],
  )
  const failureBreakdown = useMemo(
    () =>
      buildFusionFailureBreakdown({
        candidates,
        copy: c,
        costBreakdownItems,
      }),
    [c, candidates, costBreakdownItems],
  )
  const judgeAnalysis = useMemo(
    () =>
      buildFusionJudgeAnalysis({
        candidates,
        fused,
        fuser,
        modelName,
      }),
    [candidates, fused, fuser, modelName],
  )
  const preflightItems = useMemo(
    () =>
      buildFusionPreflightItems({
        copy: c,
        estimatedRunCostUsd,
        fuser,
        prompt,
        selected,
      }),
    [c, estimatedRunCostUsd, fuser, prompt, selected],
  )
  const runConfigItems = useMemo(
    () =>
      buildFusionRunConfigItems({
        activePreset,
        copy: c,
        fuser,
        selected,
      }),
    [activePreset, c, fuser, selected],
  )
  const runBlocker = useMemo(
    () =>
      buildFusionRunBlocker({
        copy: c,
        fuser,
        prompt,
        running,
        selected,
      }),
    [c, fuser, prompt, running, selected],
  )
  const addableModels = fusionModels.filter((m) => !selected.includes(m.id))

  function clearCopyFeedback() {
    setSummaryCopied(false); setSummaryCopyError(null); setFailureHandoffCopied(false); setFailureHandoffCopyError(null); setFailureRouteHandoffCopiedKind(null); setFailureRouteHandoffCopyError(null)
  }
  function editConfiguration() {
    if (fused) { setCandidates([]); setFused(null); setDegradationReason(null); setActiveRun(null) }
  }
  function applyPreset(preset: 'quality' | 'budget' | 'fast') {
    editConfiguration()
    const ids = presetModelIds(preset)
    setSelected(ids)
    setActivePreset(preset)
  }
  function removeModel(id: string) {
    editConfiguration()
    const next = selected.filter((m) => m !== id)
    setSelected(next)
    setActivePreset('custom')
  }
  function addModel(id: string) {
    if (!id || selected.includes(id)) return
    editConfiguration()
    setSelected([...selected, id])
    if (!fuser) setFuser(id)
    setActivePreset('custom')
  }

  async function copySanitizedRunSummary() {
    if (!fused) return

    setSummaryCopyError(null)
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          buildSanitizedFusionSummary({
            candidates,
            costBreakdownItems,
            degradationReason,
            estimatedRunCostUsd,
            fused,
            fuser,
            selected,
          }),
          null,
          2,
        ),
      )
      setSummaryCopied(true)
      window.setTimeout(() => setSummaryCopied(false), 2000)
    } catch {
      setSummaryCopyError(c.copySummaryFailed)
    }
  }

  async function copyFusionFailureRecoveryHandoff() {
    if (failureBreakdown.length === 0) return

    setFailureHandoffCopyError(null)
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          buildFusionFailureRecoveryHandoff({
            activePreset,
            estimatedRunCostUsd,
            failureBreakdown,
            fuser,
            selected,
          }),
          null,
          2,
        ),
      )
      setFailureHandoffCopied(true)
      window.setTimeout(() => setFailureHandoffCopied(false), 2000)
    } catch {
      setFailureHandoffCopyError(c.copyFailureHandoffFailed)
    }
  }

  async function copyFusionFailureRouteHandoff(
    item: ReturnType<typeof buildFusionFailureBreakdown>[number],
  ) {
    setFailureRouteHandoffCopyError(null)
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(buildFusionFailureRouteHandoff(item), null, 2),
      )
      setFailureRouteHandoffCopiedKind(item.kind)
      window.setTimeout(() => setFailureRouteHandoffCopiedKind(null), 2000)
    } catch {
      setFailureRouteHandoffCopyError(c.copyFailureRouteHandoffFailed)
    }
  }

  async function callModel(
    model: string,
    messages: Array<{ role: string; content: string }>,
  ): Promise<{
    content: string
    evidence: FusionResponseEvidence | null
    error: string | null
    recovery: CandidateState['recovery']
  }> {
    if (!mounted.current) return { content: '', evidence: null, error: c.failed, recovery: null }
    try {
      const fusionRequestUrl = workspaceId === null ? '/api/chat/completions' : `/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`
      const response = await fetch(fusionRequestUrl, {
        credentials: 'same-origin',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-openrouter-title': 'WheelRouter Fusion',
        },
        body: JSON.stringify({ model, messages, stream: false, max_tokens: 1024 }),
      })
      const responseEvidence = readFusionResponseEvidence(response)
      if (!response.ok) {
        const errorText = await readFusionErrorText(response)
        return {
          content: '',
          evidence: responseEvidence,
          error: `${c.failed} (HTTP ${response.status})`,
          recovery: classifyFusionFailure({
            copy: c,
            message: errorText,
            status: response.status,
          }),
        }
      }
      const data = await response.json()
      const content: string = data?.choices?.[0]?.message?.content ?? ''
      return {
        content,
        evidence: readFusionResponseEvidence(response, data),
        error: content ? null : c.failed,
        recovery: content
          ? null
          : classifyFusionFailure({ copy: c, message: c.failed }),
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : c.failed
      return {
        content: '',
        evidence: null,
        error: message,
        recovery: classifyFusionFailure({ copy: c, message }),
      }
    }
  }

  async function runFusion() {
    if (runBlocker !== null) return
    clearCopyFeedback()
    setRunning(true)
    setFused(null)
    setDegradationReason(null)
    setCandidates(
      selected.map((model) => ({
        model,
        content: '',
        evidence: null,
        error: null,
        pending: true,
        recovery: null,
      })),
    )

    const result = await runFusionOrchestration({
      callModel,
      fuser,
      models: selected,
      onCandidatesComplete: (completedCandidates) => {
        if (!mounted.current) return
        setCandidates(completedCandidates)
        if (
          completedCandidates.some(
            (candidate) => candidate.content && !candidate.error,
          )
        ) {
          setFused({
            model: fuser,
            content: '',
            evidence: null,
            error: null,
            pending: true,
            recovery: null,
          })
        }
      },
      prompt,
    })
    if (!mounted.current) return
    setDegradationReason(result.degradationReason)
    const completedFused: CandidateState = result.fused ?? {
      model: fuser, content: '', evidence: null, error: c.allFailed, pending: false,
      recovery: classifyFusionFailure({ copy: c, message: c.allFailed }),
    }
    setFused(completedFused)
    const completedCandidates = result.candidates.map((candidate) => ({
      ...candidate,
      pending: false as const,
    }))
    const localRun: FusionRunHistoryRecord = {
      candidates: completedCandidates,
      createdAt: new Date().toISOString(),
      degradationReason: result.degradationReason,
      fused: { ...completedFused, pending: false },
      fuser,
      id: crypto.randomUUID(),
      preset: activePreset,
      prompt,
      selected: [...selected],
      status: result.degradationReason === null ? 'completed' : 'degraded',
      updatedAt: new Date().toISOString(),
    }
    let savedRun = localRun
    historyRevision.current += 1
    if (session?.user.id) {
      try {
        savedRun = await createFusionRunHistory({
          candidates: localRun.candidates,
          degradationReason: localRun.degradationReason,
          fused: localRun.fused,
          fuser: localRun.fuser,
          preset: localRun.preset,
          prompt: localRun.prompt,
          selected: localRun.selected,
          status: localRun.status,
          workspaceId,
        })
        if (!mounted.current) return
        setHistoryStorage('account')
      } catch {
        if (mounted.current) setHistoryStorage('session')
      }
    }
    if (!mounted.current) return
    setHistory(previous => [savedRun, ...previous.filter(item => item.id !== savedRun.id)].slice(0, 30))
    setActiveRun(savedRun.id)
    setRunning(false)
  }

  function newRun() {
    if (running) return
    setPrompt(''); setCandidates([]); setFused(null); setDegradationReason(null); setActiveRun(null)
    clearCopyFeedback()
  }
  function selectRun(id: string) {
    if (running) return
    const run = history.find(item => item.id === id)
    if (!run) return
    clearCopyFeedback()
    setPrompt(run.prompt); setSelected(run.selected); setFuser(run.fuser); setActivePreset(run.preset)
    setCandidates(run.candidates); setFused(run.fused); setDegradationReason(run.degradationReason); setActiveRun(id)
  }
  useEffect(() => {
    const handle = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key === '/') { event.preventDefault(); newRun() } }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [running])

  const presetKeys = ['quality', 'budget', 'fast'] as const

  return (
    <main className={`fusion-page fusion-reference-page${collapsed ? ' is-collapsed' : ''}`}>
      <FusionSidebar collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} onNew={newRun} onSelect={selectRun} activeId={activeRun} runs={history} running={running} storage={historyStorage} zh={zh} />
      <div className="fusion-workspace">
      <section className="fusion-pg-head">
        <h1>{c.title}<span className="fusion-beta">{c.eyebrow.toLowerCase()}</span></h1>
        <p className="muted">{c.subtitle}</p>
      </section>

      <section className="fusion-pg-controls" aria-label={c.title}>
        <div className="fusion-preset-row" role="group" aria-label={zh ? '预设' : 'Presets'}>
          {presetKeys.map((preset) => (
            <button
              className={activePreset === preset ? 'is-active' : ''}
              key={preset}
              disabled={running}
              aria-pressed={activePreset === preset}
              onClick={() => applyPreset(preset)}
              type="button"
            >
              {c.presets[preset]}
            </button>
          ))}
          <button className={activePreset === 'custom' ? 'is-active' : ''} disabled={running} aria-pressed={activePreset === 'custom'} type="button" onClick={() => { editConfiguration(); setActivePreset('custom'); setSelected([]) }}>{c.presets.custom}</button>
        </div>

        <div className="fusion-model-chips"><span className="fusion-control-label">{zh ? '模型' : 'Models'}</span>
          {selected.map((id) => (
            <span className="fusion-model-chip" key={id} data-fusion-model={id}>
              <ChatModelIcon model={{ id }} />{modelName(id)}
              <button
                disabled={running}
                aria-label={`${zh ? '移除' : 'Remove'} ${modelName(id)}`}
                onClick={() => removeModel(id)}
                type="button"
              >
                ×
              </button>
            </span>
          ))}
          {addableModels.length > 0 && <button type="button" className="fusion-add-model" disabled={running} onClick={() => setPickerOpen(true)}>{c.addModel}</button>}
        </div>

        <label className="fusion-fuse-with">
          {c.fuseWith}
          <select disabled={running} onChange={(event) => { editConfiguration(); setFuser(event.target.value) }} value={fuser}>
            {!fuser && <option value="">{zh ? '选择模型' : 'Choose model'}</option>}
            {fusionModels.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
          </select>
        </label>

        <div className="fusion-composer">
          <textarea disabled={running} aria-label={zh ? '提示词' : 'Prompt'} onChange={(event) => { editConfiguration(); setPrompt(event.target.value) }} placeholder={c.placeholder} rows={5} value={prompt} />
          <div className="fusion-composer-toolbar"><div><button type="button" aria-label={c.costKicker} aria-expanded={costOpen} onClick={() => setCostOpen(value => !value)}><SlidersHorizontal size={17} /></button><a href="/docs" aria-label={c.openDocs}><BookOpen size={17} /></a><span>{formatUsdEstimate(estimatedRunCostUsd)} {zh ? '预估上限' : 'estimated max'}</span></div><button className="button-link fusion-send" aria-label={running ? c.running : c.run} disabled={runBlocker !== null} onClick={runFusion} type="button"><ArrowUp size={18} /></button></div>
        </div>
      </section>
      {runBlocker && prompt.trim() && <p className="fusion-run-blocker" data-fusion-run-blocker="true">{runBlocker}</p>}
      <details className="fusion-cost-details" open={costOpen} onToggle={event => setCostOpen(event.currentTarget.open)}><summary>{c.costKicker}</summary>
        <section
          className="fusion-run-estimate"
          data-fusion-run-estimate="true"
        >
          <div>
            <span>{c.costKicker}</span>
            <strong>{formatUsdEstimate(estimatedRunCostUsd)}</strong>
            <p>{c.estimateLabel}</p>
          </div>
          <dl>
            <div>
              <dt>{c.selectedLabel}</dt>
              <dd>{selected.length}</dd>
            </div>
            <div>
              <dt>{c.fuserLabel}</dt>
              <dd>{modelName(fuser)}</dd>
            </div>
          </dl>
          <div className="fusion-run-config" data-fusion-run-config="true">
            <strong>{c.configTitle}</strong>
            <dl>
              {runConfigItems.map((item) => (
                <div data-fusion-run-config-item={item.key} key={item.key}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="fusion-cost-breakdown" data-fusion-cost-breakdown="true">
            <strong>{c.costBreakdownTitle}</strong>
            <div className="fusion-cost-breakdown-grid">
              {costBreakdownItems.map((item) => (
                <div
                  data-fusion-cost-model={item.modelId}
                  data-fusion-cost-role={item.role}
                  key={`${item.role}-${item.modelId}`}
                >
                  <span>
                    {item.role === 'fuser'
                      ? c.costBreakdownFuser
                      : c.costBreakdownCandidate}
                  </span>
                  <b>{modelName(item.modelId)}</b>
                  <small>
                    {c.costBreakdownProvider}: {item.provider}
                  </small>
                  <small>
                    {c.costBreakdownEstimatedCost}:{' '}
                    {formatUsdEstimate(item.estimatedCostUsd)}
                  </small>
                </div>
              ))}
            </div>
          </div>
          <p>{c.recoveryBody}</p>
          <div className="fusion-preflight" data-fusion-preflight-checklist="true">
            <strong>{c.preflightTitle}</strong>
            <ul>
              {preflightItems.map((item) => (
                <li data-state={item.ready ? 'ready' : 'blocked'} key={item.label}>
                  <span>{item.ready ? '✓' : '!'}</span>
                  <div>
                    <b>{item.label}</b>
                    <small>{item.body}</small>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="fusion-recovery-actions">
            <Link
              className="button-link secondary"
              data-fusion-recovery-playground="true"
              search={emptyPlaygroundSearch}
              to="/playground"
            >
              {c.openPlayground}
            </Link>
            <Link
              className="button-link secondary"
              data-fusion-recovery-workspaces="true"
              to="/dashboard"
            >
              {c.openWorkspaces}
            </Link>
            <Link
              className="button-link secondary"
              data-fusion-recovery-docs="true"
              to="/docs"
            >
              {c.openDocs}
            </Link>
          </div>
        </section>

      </details>
      {pickerOpen && <FusionModelPicker models={addableModels} onChoose={addModel} onClose={() => setPickerOpen(false)} zh={zh} />}

      {fused ? (
        <section className="fusion-result" aria-label={c.fused}>
          <h2>{c.fused}</h2>
          {degradationReason === 'judge_failed' ? (
            <p
              className="fusion-error"
              data-fusion-degradation-reason="judge_failed"
              role="status"
            >
              {c.judgeDegraded}
            </p>
          ) : null}
          <dl className="fusion-run-summary" data-fusion-run-summary="true">
            <div>
              <dt>{c.summarySuccessful}</dt>
              <dd data-fusion-summary-successful="true">{runSummary.successful}</dd>
            </div>
            <div>
              <dt>{c.summaryFailed}</dt>
              <dd data-fusion-summary-failed="true">{runSummary.failed}</dd>
            </div>
            <div>
              <dt>{c.summaryFuser}</dt>
              <dd>{runSummary.fuserLabel}</dd>
            </div>
            <div>
              <dt>{c.summaryEstimate}</dt>
              <dd>{formatUsdEstimate(runSummary.estimatedRunCostUsd)}</dd>
            </div>
            <div>
              <dt>{c.summaryMeasuredCost}</dt>
              <dd
                data-fusion-summary-measured-cost="true"
                data-fusion-summary-measured-cost-complete={String(
                  runSummary.measuredRunCostComplete,
                )}
              >
                {formatUsdMeasured(runSummary.measuredRunCostMicroUsd)}
                {runSummary.measuredRunCostMicroUsd !== null &&
                !runSummary.measuredRunCostComplete
                  ? ` (${c.summaryMeasuredCostPartial})`
                  : null}
              </dd>
            </div>
            <div>
              <dt>{c.summarySuccessfulCost}</dt>
              <dd data-fusion-summary-successful-cost="true">
                {formatUsdEstimate(runSummary.successfulCandidateCostUsd)}
              </dd>
            </div>
            <div>
              <dt>{c.summaryFailedCost}</dt>
              <dd data-fusion-summary-failed-cost="true">
                {formatUsdEstimate(runSummary.failedCandidateCostUsd)}
              </dd>
            </div>
            <div>
              <dt>{c.summaryFuserCost}</dt>
              <dd data-fusion-summary-fuser-cost="true">
                {formatUsdEstimate(runSummary.fuserCostUsd)}
              </dd>
            </div>
          </dl>
          <section
            className="fusion-judge-analysis"
            data-fusion-judge-analysis="true"
          >
            <strong>{c.judgeAnalysisTitle}</strong>
            <dl>
              {[
                ['consensus', c.judgeConsensus, judgeAnalysis.consensus],
                [
                  'contradictions',
                  c.judgeContradictions,
                  judgeAnalysis.contradictions,
                ],
                ['coverage_gaps', c.judgeCoverageGaps, judgeAnalysis.coverage_gaps],
                [
                  'unique_insights',
                  c.judgeUniqueInsights,
                  judgeAnalysis.unique_insights,
                ],
                ['blind_spots', c.judgeBlindSpots, judgeAnalysis.blind_spots],
              ].map(([key, label, value]) => (
                <div data-fusion-judge-analysis-item={key} key={key}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section
            className="fusion-failure-breakdown"
            data-fusion-failure-breakdown="true"
          >
            <strong>{c.failureBreakdownTitle}</strong>
            {failureBreakdown.length > 0 ? (
              <ul>
                {failureBreakdown.map((item) => (
                  <li
                    data-fusion-failure-kind={item.kind}
                    data-fusion-failure-sample={item.sampleModel ?? ''}
                    key={item.kind}
                  >
                    <span>{item.label}</span>
                    <b>{item.count}</b>
                    <small data-fusion-failure-priority="true">
                      {c.failureBreakdownPriority} {item.priority}
                    </small>
                    <small data-fusion-failure-cost="true">
                      {c.failureBreakdownCost}:{' '}
                      {formatUsdEstimate(item.estimatedFailedCostUsd)}
                    </small>
                    <small data-fusion-failure-handoff="true">
                      {item.action.target}
                    </small>
                    <small data-fusion-failure-next-fix="true">
                      {c.failureBreakdownNextFix}: {item.nextFix}
                    </small>
                    <a
                      className="fusion-failure-action"
                      data-fusion-failure-action="true"
                      href={item.action.href}
                    >
                      {item.action.label}
                    </a>
                    <button
                      className="fusion-failure-action"
                      data-fusion-copy-failure-route-handoff={item.kind}
                      onClick={() => void copyFusionFailureRouteHandoff(item)}
                      type="button"
                    >
                      {failureRouteHandoffCopiedKind === item.kind
                        ? c.copiedFailureRouteHandoff
                        : c.copyFailureRouteHandoff}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{c.failureBreakdownEmpty}</p>
            )}
            {failureBreakdown.length > 0 ? (
              <div
                className="fusion-failure-handoff-actions"
                data-fusion-failure-recovery-handoff="true"
              >
                <button
                  className="button-link secondary"
                  data-fusion-copy-failure-recovery-handoff="true"
                  onClick={() => void copyFusionFailureRecoveryHandoff()}
                  type="button"
                >
                  {failureHandoffCopied
                    ? c.copiedFailureHandoff
                    : c.copyFailureHandoff}
                </button>
                <a
                  className="button-link secondary"
                  data-fusion-failure-dashboard-workspaces="true"
                  href="/dashboard#workspaces"
                >
                  {c.failureHandoffWorkspaces}
                </a>
                <a
                  className="button-link secondary"
                  data-fusion-failure-docs-recovery="true"
                  href="/docs#first-success"
                >
                  {c.failureHandoffDocsRecovery}
                </a>
                {failureHandoffCopyError ? (
                  <p className="fusion-error" role="alert">
                    {failureHandoffCopyError}
                  </p>
                ) : null}
                {failureRouteHandoffCopyError ? (
                  <p
                    className="fusion-error"
                    data-fusion-failure-route-handoff-error="true"
                    role="alert"
                  >
                    {failureRouteHandoffCopyError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
          <div
            className="fusion-summary-actions"
            data-fusion-summary-actions="true"
          >
            <button
              className="button-link secondary"
              data-fusion-copy-sanitized-summary="true"
              onClick={() => void copySanitizedRunSummary()}
              type="button"
            >
              {summaryCopied ? c.copiedSummary : c.copySummary}
            </button>
            {summaryCopyError ? (
              <p className="fusion-error" role="alert">
                {summaryCopyError}
              </p>
            ) : null}
          </div>
          <article className="fusion-fused-card" data-fusion-fused>
            <p className="eyebrow">{modelName(fused.model)}</p>
            {fused.pending ? (
              <p className="muted">{c.pending}</p>
            ) : fused.error ? (
              <FusionErrorRecovery error={fused.error} recovery={fused.recovery} />
            ) : (
              <div className="fusion-text">{fused.content}</div>
            )}
            <FusionResponseEvidenceView
              copy={c}
              evidence={fused.evidence}
              role="fuser"
            />
          </article>
        </section>
      ) : null}

      {candidates.length > 0 ? (
        <section className="fusion-candidates" aria-label={c.candidates}>
          <h2>{c.candidates}</h2>
          <div className="fusion-candidate-grid">
            {candidates.map((cand) => (
              <article className="fusion-candidate-card" data-fusion-candidate={cand.model} key={cand.model}>
                <p className="eyebrow">{modelName(cand.model)}</p>
                {cand.pending ? (
                  <p className="muted">{c.pending}</p>
                ) : cand.error ? (
                  <FusionErrorRecovery error={cand.error} recovery={cand.recovery} />
                ) : (
                  <div className="fusion-text">{cand.content}</div>
                )}
                <FusionResponseEvidenceView
                  copy={c}
                  evidence={cand.evidence}
                  role="candidate"
                />
              </article>
            ))}
          </div>
        </section>
      ) : (
        <section className="fusion-empty">
          <p className="muted">{c.empty}</p>
        </section>
      )}

      <details className="fusion-developer-details"><summary>{zh ? '路由与开发者资源' : 'Routing and developer resources'}</summary>
      <section className="fusion-flow" aria-label="Fusion routing flow">
        {fusionSteps(t).map((step) => (
          <article key={step.title}>
            {step.icon}
            <span>{step.kicker}</span>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
          </article>
        ))}
      </section>

      <section className="fusion-code">
        <div>
          <p className="eyebrow">{t('fusion.requestEyebrow')}</p>
          <h2>{t('fusion.requestTitle')}</h2>
          <p>{t('fusion.requestBody')}</p>
        </div>
        <pre className="code-sample">
          <code>{`{
  "model": "auto",
  "provider": {
    "sort": "price",
    "order": ["openai", "anthropic"],
    "allow_fallbacks": true,
    "max_price": {
      "prompt": 0.5,
      "completion": 2
    },
    "data_collection": "deny"
  }
}`}</code>
        </pre>
      </section>

      <section className="fusion-dev-resources">
        <p className="eyebrow">{t('common.apiReference')}</p>
        <div className="home-actions">
          <Link className="button-link secondary" to="/docs">
            {t('common.docs')}
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
        </div>
      </section>
      </details>
      </div>
    </main>
  )
}

function estimateFusionRunCostUsd({
  fuser,
  prompt,
  selected,
}: {
  fuser: string
  prompt: string
  selected: Array<string>
}) {
  return buildFusionCostBreakdownItems({ fuser, prompt, selected }).reduce(
    (total, item) => total + item.estimatedCostUsd,
    0,
  )
}

function buildFusionCostBreakdownItems({
  fuser,
  prompt,
  selected,
}: {
  fuser: string
  prompt: string
  selected: Array<string>
}) {
  const modelById = new Map(gatewayModels.map((model) => [model.id, model]))
  const promptTokens = Math.max(1, Math.ceil(prompt.length / 4))
  const maxCandidateOutputTokens = 1024
  const candidateItems = selected.map((modelId) => {
    const model = modelById.get(modelId)
    const estimatedCostUsd = model
      ? (promptTokens / 1_000_000) * model.pricing.inputPerMillionUsd +
        (maxCandidateOutputTokens / 1_000_000) * model.pricing.outputPerMillionUsd
      : 0

    return {
      estimatedCostUsd,
      modelId,
      provider: model?.provider ?? 'unknown',
      role: 'candidate' as const,
    }
  })

  const fuserModel = modelById.get(fuser)
  const fuserInputTokens = promptTokens + selected.length * maxCandidateOutputTokens
  const fuserCostUsd = fuserModel
    ? (fuserInputTokens / 1_000_000) * fuserModel.pricing.inputPerMillionUsd +
      (maxCandidateOutputTokens / 1_000_000) * fuserModel.pricing.outputPerMillionUsd
    : 0

  return [
    ...candidateItems,
    {
      estimatedCostUsd: fuserCostUsd,
      modelId: fuser,
      provider: fuserModel?.provider ?? 'unknown',
      role: 'fuser' as const,
    },
  ]
}

function formatUsdEstimate(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '$0.00'
  if (value < 0.01) return `<$0.01`
  return `$${value.toFixed(2)}`
}

function formatUsdMeasured(microUsd: number | null) {
  return microUsd === null ? '—' : `$${(microUsd / 1_000_000).toFixed(6)}`
}

function buildFusionPreflightItems({
  copy,
  estimatedRunCostUsd,
  fuser,
  prompt,
  selected,
}: {
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  estimatedRunCostUsd: number
  fuser: string
  prompt: string
  selected: Array<string>
}) {
  const hasCandidates = selected.length >= 2
  const hasFuser = fusionModels.some(model => model.id === fuser)
  const hasPrompt = prompt.trim().length > 0
  const hasCostEstimate = Number.isFinite(estimatedRunCostUsd) && estimatedRunCostUsd >= 0

  return [
    {
      body: hasCandidates
        ? copy.preflightCandidatesReady
        : copy.preflightCandidatesBlocked,
      label: copy.preflightCandidates,
      ready: hasCandidates,
    },
    {
      body: hasFuser ? copy.preflightFuserReady : copy.preflightFuserBlocked,
      label: copy.preflightFuser,
      ready: hasFuser,
    },
    {
      body: hasPrompt ? copy.preflightPromptReady : copy.preflightPromptBlocked,
      label: copy.preflightPrompt,
      ready: hasPrompt,
    },
    {
      body: copy.preflightCostReady,
      label: copy.preflightCost,
      ready: hasCostEstimate,
    },
  ]
}

function buildFusionRunConfigItems({
  activePreset,
  copy,
  fuser,
  selected,
}: {
  activePreset: 'quality' | 'budget' | 'fast' | 'custom'
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  fuser: string
  selected: Array<string>
}) {
  return [
    {
      key: 'preset',
      label: copy.configPreset,
      value: copy.presets[activePreset],
    },
    {
      key: 'candidate_models',
      label: copy.configCandidateModels,
      value: String(selected.length),
    },
    {
      key: 'fuser_included',
      label: copy.configFuserIncluded,
      value: fusionModels.some(model => model.id === fuser) ? copy.configYes : copy.configNo,
    },
    {
      key: 'recovery_handoff',
      label: copy.configRecovery,
      value: copy.configRecoveryReady,
    },
  ]
}

function buildFusionRunBlocker({
  copy,
  fuser,
  prompt,
  running,
  selected,
}: {
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  fuser: string
  prompt: string
  running: boolean
  selected: Array<string>
}) {
  if (running) return copy.runBlockedRunning
  if (selected.length < 2) return copy.runBlockedCandidates
  if (!fusionModels.some(model => model.id === fuser)) return copy.runBlockedFuser
  if (prompt.trim().length === 0) return copy.runBlockedPrompt
  return null
}

function buildFusionRunSummary({
  candidates,
  costBreakdownItems,
  estimatedRunCostUsd,
  fused,
  fuserLabel,
}: {
  candidates: Array<CandidateState>
  costBreakdownItems: ReturnType<typeof buildFusionCostBreakdownItems>
  estimatedRunCostUsd: number
  fused: CandidateState | null
  fuserLabel: string
}) {
  const costAttribution = buildFusionCostAttribution({
    candidates,
    costBreakdownItems,
  })
  const executedEvidence = [
    ...candidates
      .filter((candidate) => !candidate.pending)
      .map((candidate) => candidate.evidence),
    ...(fused && !fused.pending ? [fused.evidence] : []),
  ]
  const hasMeasuredCost = executedEvidence.some(
    (evidence) => typeof evidence?.usage?.costMicroUsd === 'number',
  )
  const measuredRunCostComplete =
    executedEvidence.length > 0 &&
    executedEvidence.every(
      (evidence) => typeof evidence?.usage?.costMicroUsd === 'number',
    )

  return {
    estimatedRunCostUsd,
    failed: candidates.filter((candidate) => candidate.error).length,
    fuserLabel,
    measuredRunCostComplete,
    measuredRunCostMicroUsd: hasMeasuredCost
      ? sumFusionMeasuredCostMicroUsd(executedEvidence)
      : null,
    ...costAttribution,
    successful: candidates.filter(
      (candidate) => candidate.content && !candidate.error,
    ).length,
  }
}

function buildFusionJudgeAnalysis({
  candidates,
  fused,
  fuser,
  modelName,
}: {
  candidates: Array<CandidateState>
  fused: CandidateState | null
  fuser: string
  modelName: (id: string) => string
}) {
  const successful = candidates.filter(
    (candidate) => candidate.content && !candidate.error,
  )
  const failed = candidates.filter((candidate) => candidate.error)
  const failureKinds = Array.from(
    new Set(failed.map((candidate) => candidate.recovery?.kind ?? 'unknown')),
  )
  const providerNames = Array.from(
    new Set(
      successful
        .map((candidate) => gatewayModels.find((model) => model.id === candidate.model)?.provider)
        .filter(Boolean),
    ),
  )

  return {
    blind_spots:
      fused?.error
        ? `Fuser ${modelName(fuser)} failed, so the fused answer still needs a single-model retry.`
        : failed.length > 0
          ? `${failed.length} candidate route(s) did not produce content and are excluded from answer evidence.`
          : 'No route-level blind spots detected from this run.',
    consensus:
      successful.length >= 2
        ? `${successful.length} candidate answers were available for synthesis.`
        : successful.length === 1
          ? 'Only one candidate answer succeeded, so consensus is weak.'
          : 'No candidate answer succeeded, so there is no consensus.',
    contradictions:
      failureKinds.length > 0
        ? `Route failures grouped by ${failureKinds.join(', ')} need resolution before comparing answer disagreements.`
        : 'No route failures surfaced before synthesis; inspect answer text manually for factual disagreements.',
    coverage_gaps:
      failed.length > 0
        ? `${failed.length} of ${candidates.length} selected candidate route(s) were missing from the synthesis set.`
        : 'All selected candidate routes contributed to the synthesis set.',
    unique_insights:
      providerNames.length > 0
        ? `Successful evidence came from ${providerNames.join(', ')} provider route(s).`
        : 'No successful provider route evidence is available yet.',
  }
}

function buildFusionCostAttribution({
  candidates,
  costBreakdownItems,
}: {
  candidates: Array<CandidateState>
  costBreakdownItems: ReturnType<typeof buildFusionCostBreakdownItems>
}) {
  const candidateStateByModel = new Map(candidates.map((candidate) => [candidate.model, candidate]))

  return costBreakdownItems.reduce(
    (summary, item) => {
      if (item.role === 'fuser') {
        summary.fuserCostUsd += item.estimatedCostUsd
        return summary
      }

      const candidate = candidateStateByModel.get(item.modelId)
      if (candidate?.content && !candidate.error) {
        summary.successfulCandidateCostUsd += item.estimatedCostUsd
      } else if (candidate?.error) {
        summary.failedCandidateCostUsd += item.estimatedCostUsd
      }
      return summary
    },
    {
      failedCandidateCostUsd: 0,
      fuserCostUsd: 0,
      successfulCandidateCostUsd: 0,
    },
  )
}

function buildFusionFailureBreakdown({
  candidates,
  copy,
  costBreakdownItems,
}: {
  candidates: Array<CandidateState>
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  costBreakdownItems: ReturnType<typeof buildFusionCostBreakdownItems>
}) {
  const counts = new Map<FusionRecoveryKind, number>()
  const estimatedFailedCostUsd = new Map<FusionRecoveryKind, number>()
  const routeCostByModel = new Map(
    costBreakdownItems
      .filter((item) => item.role === 'candidate')
      .map((item) => [item.modelId, item.estimatedCostUsd]),
  )
  const sampleModels = new Map<FusionRecoveryKind, string>()
  for (const candidate of candidates) {
    if (!candidate.error) continue
    const kind = candidate.recovery?.kind ?? 'unknown'
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
    estimatedFailedCostUsd.set(
      kind,
      (estimatedFailedCostUsd.get(kind) ?? 0) + (routeCostByModel.get(candidate.model) ?? 0),
    )
    if (!sampleModels.has(kind)) {
      sampleModels.set(kind, candidate.model)
    }
  }

  return (['auth', 'credits', 'model', 'provider', 'rate_limit', 'unknown'] as const)
    .map((kind) => {
      const sampleModel = sampleModels.get(kind)
      const sampleProvider = sampleModel
        ? gatewayModels.find((model) => model.id === sampleModel)?.provider
        : undefined

      return {
        action: {
          href: fusionFailureActionHref({ kind, sampleModel, sampleProvider }),
          label: copy.failureActions[kind],
          target: fusionFailureActionTarget({ copy, kind }),
        },
        count: counts.get(kind) ?? 0,
        estimatedFailedCostUsd: estimatedFailedCostUsd.get(kind) ?? 0,
        kind,
        label: copy.failureKinds[kind],
        nextFix: copy.failureNextFixes[kind],
        priority: 0,
        sampleModel,
        sampleProvider,
      }
    })
    .filter((item) => item.count > 0)
    .sort((left, right) => right.estimatedFailedCostUsd - left.estimatedFailedCostUsd)
    .map((item, index) => ({
      ...item,
      priority: index + 1,
    }))
}

function fusionFailureActionHref({
  kind,
  sampleModel,
  sampleProvider,
}: {
  kind: FusionRecoveryKind
  sampleModel?: string
  sampleProvider?: string
}) {
  switch (kind) {
    case 'auth':
      return '/login'
    case 'credits':
      return '/dashboard#billing'
    case 'model':
      return buildPublicFusionHandoffPath('/models', {
        provider: sampleProvider,
        q: sampleModel,
      })
    case 'provider':
      return buildPublicFusionHandoffPath('/providers', {
        q: sampleProvider,
      })
    case 'rate_limit':
    case 'unknown':
      return buildFusionPlaygroundRecoveryHref({ sampleModel, sampleProvider })
  }
}

function buildFusionPlaygroundRecoveryHref({
  sampleModel,
  sampleProvider,
}: {
  sampleModel?: string
  sampleProvider?: string
}) {
  return buildPublicFusionHandoffPath(
    '/playground',
    createPlaygroundSearch({
      fusionRecovery: true,
      model: sampleModel,
      providerOnly: sampleProvider,
    }),
  )
}

function fusionFailureActionTarget({
  copy,
  kind,
}: {
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  kind: FusionRecoveryKind
}) {
  switch (kind) {
    case 'auth':
      return copy.failureHandoffApiKeys
    case 'credits':
      return copy.failureHandoffBilling
    case 'model':
      return copy.failureHandoffModels
    case 'provider':
      return copy.failureHandoffProviders
    case 'rate_limit':
    case 'unknown':
      return copy.failureHandoffPlayground
  }
}

function buildPublicFusionHandoffPath(
  pathname: '/models' | '/providers' | '/playground',
  params: Record<string, boolean | number | string | undefined>,
) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== false && value !== '') {
      search.set(key, String(value))
    }
  }
  const query = search.toString()
  return query ? `${pathname}?${query}` : pathname
}

function buildSanitizedFusionSummary({
  candidates,
  costBreakdownItems,
  degradationReason,
  estimatedRunCostUsd,
  fused,
  fuser,
  selected,
}: {
  candidates: Array<CandidateState>
  costBreakdownItems: ReturnType<typeof buildFusionCostBreakdownItems>
  degradationReason: 'judge_failed' | null
  estimatedRunCostUsd: number
  fused: CandidateState
  fuser: string
  selected: Array<string>
}) {
  const costAttribution = buildFusionCostAttribution({
    candidates,
    costBreakdownItems,
  })

  return {
    object: 'ai_gateway.fusion.sanitized_run_summary',
    child_generations: candidates.map((candidate) => ({
      cache_source_id: candidate.evidence?.cacheSourceId ?? null,
      cost_micro_usd: candidate.evidence?.usage?.costMicroUsd ?? null,
      generation_id: candidate.evidence?.generationId ?? null,
      is_byok: candidate.evidence?.usage?.isByok ?? null,
      model: candidate.model,
      provider: candidate.evidence?.provider ?? null,
      provider_request_id: candidate.evidence?.providerRequestId ?? null,
      provider_response_id: candidate.evidence?.providerResponseId ?? null,
      status_code: candidate.evidence?.statusCode ?? null,
      total_tokens: candidate.evidence?.usage?.totalTokens ?? null,
      upstream_model: candidate.evidence?.upstreamModel ?? null,
    })),
    candidate_models: selected,
    degradation_reason: degradationReason,
    cost_attribution: {
      failed_candidate_cost_usd: Number(costAttribution.failedCandidateCostUsd.toFixed(6)),
      fuser_cost_usd: Number(costAttribution.fuserCostUsd.toFixed(6)),
      successful_candidate_cost_usd: Number(
        costAttribution.successfulCandidateCostUsd.toFixed(6),
      ),
    },
    estimated_max_cost_usd: Number(estimatedRunCostUsd.toFixed(6)),
    fuser_generation: {
      cache_source_id: fused.evidence?.cacheSourceId ?? null,
      cost_micro_usd: fused.evidence?.usage?.costMicroUsd ?? null,
      generation_id: fused.evidence?.generationId ?? null,
      is_byok: fused.evidence?.usage?.isByok ?? null,
      model: fused.model,
      provider: fused.evidence?.provider ?? null,
      provider_request_id: fused.evidence?.providerRequestId ?? null,
      provider_response_id: fused.evidence?.providerResponseId ?? null,
      status_code: fused.evidence?.statusCode ?? null,
      total_tokens: fused.evidence?.usage?.totalTokens ?? null,
      upstream_model: fused.evidence?.upstreamModel ?? null,
    },
    measured_total_cost_complete: [
      ...candidates.map((candidate) => candidate.evidence),
      fused.evidence,
    ].every(
      (evidence) => typeof evidence?.usage?.costMicroUsd === 'number',
    ),
    measured_total_cost_micro_usd: sumFusionMeasuredCostMicroUsd([
      ...candidates.map((candidate) => candidate.evidence),
      fused.evidence,
    ]),
    failure_breakdown: buildFusionFailureBreakdown({
      candidates,
      copy: FUSION_COPY.en,
      costBreakdownItems,
    }).map((item) => ({
      count: item.count,
      estimated_failed_cost_usd: Number(item.estimatedFailedCostUsd.toFixed(6)),
      handoff_href: item.action.href,
      handoff_target: item.action.target,
      kind: item.kind,
      priority: item.priority,
    })),
    failed_candidates: candidates
      .filter((candidate) => candidate.error)
      .map((candidate) => ({
        model: candidate.model,
        recovery_kind: candidate.recovery?.kind ?? 'unknown',
      })),
    fuser_model: fuser,
    fused_status: fused.error ? 'failed' : 'succeeded',
    judge_analysis: buildFusionJudgeAnalysis({
      candidates,
      fused,
      fuser,
      modelName: (id) => id,
    }),
    redacted_fields: ['prompt', 'candidate_answers', 'fused_answer', 'api_key'],
    successful_candidate_count: candidates.filter(
      (candidate) => candidate.content && !candidate.error,
    ).length,
    total_candidate_count: candidates.length,
  }
}

function buildFusionFailureRecoveryHandoff({
  activePreset,
  estimatedRunCostUsd,
  failureBreakdown,
  fuser,
  selected,
}: {
  activePreset: 'quality' | 'budget' | 'fast' | 'custom'
  estimatedRunCostUsd: number
  failureBreakdown: ReturnType<typeof buildFusionFailureBreakdown>
  fuser: string
  selected: Array<string>
}) {
  return {
    object: 'ai_gateway.fusion.failure_recovery_handoff',
    dashboard_workspaces_href: '/dashboard#workspaces',
    docs_first_success_step: 'recovery-handoff',
    docs_recovery_href: '/docs#first-success',
    estimated_max_cost_usd: Number(estimatedRunCostUsd.toFixed(6)),
    failed_candidate_count: failureBreakdown.reduce(
      (total, item) => total + item.count,
      0,
    ),
    failure_breakdown: failureBreakdown.map((item) => ({
      count: item.count,
      estimated_failed_cost_usd: Number(item.estimatedFailedCostUsd.toFixed(6)),
      handoff_href: item.action.href,
      handoff_target: item.action.target,
      kind: item.kind,
      next_fix: item.nextFix,
      playground_prefill: item.action.href.startsWith('/playground')
        ? {
            fusion_recovery: '1',
            model: item.sampleModel ?? null,
            provider_only: item.sampleProvider ?? null,
          }
        : null,
      priority: item.priority,
      sample_model: item.sampleModel ?? null,
      sample_provider: item.sampleProvider ?? null,
    })),
    fuser_model: fuser,
    preset: activePreset,
    redacted_fields: ['prompt', 'candidate_answers', 'fused_answer', 'api_key'],
    recovery_surfaces: Array.from(
      new Set([
        ...failureBreakdown.map((item) => item.action.target),
        'Dashboard Workspaces',
        'Docs first-success recovery',
      ]),
    ),
    selected_candidate_models: selected,
  }
}

function buildFusionFailureRouteHandoff(
  item: ReturnType<typeof buildFusionFailureBreakdown>[number],
) {
  return {
    object: 'ai_gateway.fusion.failure_route_handoff',
    dashboard_workspaces_href: '/dashboard#workspaces',
    docs_first_success_step: 'recovery-handoff',
    docs_recovery_href: '/docs#first-success',
    estimated_failed_cost_usd: Number(item.estimatedFailedCostUsd.toFixed(6)),
    failed_candidate_count: item.count,
    handoff_href: item.action.href,
    handoff_target: item.action.target,
    kind: item.kind,
    next_fix: item.nextFix,
    playground_prefill: item.action.href.startsWith('/playground')
      ? {
          fusion_recovery: '1',
          model: item.sampleModel ?? null,
          provider_only: item.sampleProvider ?? null,
        }
      : null,
    priority: item.priority,
    redacted_fields: ['prompt', 'candidate_answers', 'fused_answer', 'api_key'],
    sample_model: item.sampleModel ?? null,
    sample_provider: item.sampleProvider ?? null,
  }
}

async function readFusionErrorText(response: Response) {
  try {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const data = await response.json()
      return String(data?.error?.code ?? data?.error?.message ?? data?.message ?? '')
    }
    return await response.text()
  } catch {
    return ''
  }
}

function classifyFusionFailure({
  copy,
  message,
  status,
}: {
  copy: (typeof FUSION_COPY)['en'] | (typeof FUSION_COPY)['zh']
  message: string
  status?: number
}): CandidateState['recovery'] {
  const normalized = message.toLowerCase()
  if (
    status === 401 ||
    status === 403 ||
    normalized.includes('invalid_api_key') ||
    normalized.includes('chat_session_unavailable')
  ) {
    return { body: copy.recoveryAuth, kind: 'auth' }
  }
  if (
    status === 402 ||
    normalized.includes('insufficient_credits') ||
    normalized.includes('credit')
  ) {
    return { body: copy.recoveryCredits, kind: 'credits' }
  }
  if (
    status === 404 ||
    normalized.includes('model_not_found') ||
    normalized.includes('model not found')
  ) {
    return { body: copy.recoveryModel, kind: 'model' }
  }
  if (status === 429 || normalized.includes('quota') || normalized.includes('rate')) {
    return { body: copy.recoveryRateLimit, kind: 'rate_limit' }
  }
  if (
    status === 503 ||
    status === 502 ||
    normalized.includes('provider') ||
    normalized.includes('upstream')
  ) {
    return { body: copy.recoveryProvider, kind: 'provider' }
  }
  return { body: copy.recoveryUnknown, kind: 'unknown' }
}

function FusionResponseEvidenceView({
  copy,
  evidence,
  role,
}: {
  copy: typeof FUSION_COPY.en | typeof FUSION_COPY.zh
  evidence: FusionResponseEvidence | null
  role: 'candidate' | 'fuser'
}) {
  if (!evidence) return null

  return (
    <dl
      className="fusion-response-evidence"
      data-fusion-response-evidence={role}
    >
      <div>
        <dt>{copy.evidenceGeneration}</dt>
        <dd data-fusion-evidence-generation="true">
          {evidence.generationId ?? '—'}
        </dd>
      </div>
      <div>
        <dt>{copy.evidenceProvider}</dt>
        <dd data-fusion-evidence-provider="true">{evidence.provider ?? '—'}</dd>
      </div>
      <div>
        <dt>{copy.evidenceRequest}</dt>
        <dd data-fusion-evidence-request="true">
          {evidence.providerRequestId ?? '—'}
        </dd>
      </div>
      <div>
        <dt>{copy.evidenceStatus}</dt>
        <dd data-fusion-evidence-status="true">{evidence.statusCode ?? '—'}</dd>
      </div>
      <div>
        <dt>{copy.evidenceTokens}</dt>
        <dd data-fusion-evidence-tokens="true">
          {evidence.usage?.totalTokens ?? '—'}
        </dd>
      </div>
      <div>
        <dt>{copy.evidenceMeasuredCost}</dt>
        <dd data-fusion-evidence-measured-cost="true">
          {formatUsdMeasured(evidence.usage?.costMicroUsd ?? null)}
        </dd>
      </div>
    </dl>
  )
}

function FusionErrorRecovery({
  error,
  recovery,
}: {
  error: string
  recovery: CandidateState['recovery']
}) {
  return (
    <div
      className="fusion-error-recovery"
      data-fusion-error-recovery={recovery?.kind ?? 'unknown'}
    >
      <p className="fusion-error">{error}</p>
      {recovery ? <p>{recovery.body}</p> : null}
    </div>
  )
}

function fusionSteps(t: (key: string) => string) {
  // Fusion is our product-language layer above provider routing. Keeping this
  // page declarative makes it easy to evolve copy as the routing engine gains
  // cache, eval, and regional policy support.
  return [
    {
      body: t('fusion.stepCatalogBody'),
      icon: <Sparkles size={30} />,
      kicker: '01',
      title: t('fusion.stepCatalogTitle'),
    },
    {
      body: t('fusion.stepPolicyBody'),
      icon: <ListFilter size={30} />,
      kicker: '02',
      title: t('fusion.stepPolicyTitle'),
    },
    {
      body: t('fusion.stepRouteBody'),
      icon: <GitBranch size={30} />,
      kicker: '03',
      title: t('fusion.stepRouteTitle'),
    },
    {
      body: t('fusion.stepMeasureBody'),
      icon: <Gauge size={30} />,
      kicker: '04',
      title: t('fusion.stepMeasureTitle'),
    },
    {
      body: t('fusion.stepPrivacyBody'),
      icon: <ShieldCheck size={30} />,
      kicker: '05',
      title: t('fusion.stepPrivacyTitle'),
    },
  ] as const
}
