import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Trophy,
  Layers,
  Receipt,
  ChartNoAxesCombined,
  FlaskConical,
  Zap,
  Globe,
  Code,
  FileText,
  Wrench,
  Images,
  Blocks,
  Type,
  Image,
  Video,
  AudioLines,
  Mic,
  ArrowDownUp,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";
import { gatewayModels } from "#/lib/ai/models";
import type {
  listRankings,
  listRankingModelWeeklySeries,
  listModelTrend,
} from "#/lib/usage";
import { RankingsChart } from "./RankingsChart";
import { BenchmarkScatter, SessionCostChart } from "./RankingsComparisons";
import {
  aggregateAuthors,
  compactNumber,
  modalities,
  modelLabel,
  rankingSnapshot as snapshot,
  type ChartPoint,
  type RankingModality,
} from "./rankings-data";

type Props = {
  rankings: Awaited<ReturnType<typeof listRankings>>;
  modelWeekly: Awaited<ReturnType<typeof listRankingModelWeeklySeries>>;
  modelTrend: Awaited<ReturnType<typeof listModelTrend>>;
  initialModality?: RankingModality;
  initialSource?: "openrouter" | "gateway";
  initialFilter?: string;
  initialOpenness?: "all" | "open" | "closed";
  initialMetric?: "tokens" | "requests";
  initialPeriod?: "day" | "week" | "month";
  onSelectionChange?: (
    modality: RankingModality,
    source: "openrouter" | "gateway",
  ) => void;
  onFiltersChange?: (
    filters: Partial<{
      filter: string;
      openness: "all" | "open" | "closed";
      metric: "tokens" | "requests";
      period: "day" | "week" | "month";
    }>,
  ) => void;
};
const sectionDefs = [
  ["top-models", "Top Models", "热门模型", BarChart3],
  ["leaderboard", "Leaderboard", "排行榜", Trophy],
  ["tasks", "Top models by task", "按任务排行", Layers],
  ["session-cost", "Cost per session", "会话成本", Receipt],
  ["market-share", "Market Share", "市场份额", ChartNoAxesCombined],
  ["benchmarks", "Benchmarks", "基准测试", FlaskConical],
  ["fastest", "Fastest models", "最快模型", Zap],
  ["languages", "Languages", "语言", Globe],
  ["programming", "Programming", "编程", Code],
  ["context", "Context Length", "上下文长度", FileText],
  ["tools", "Tool Calls", "工具调用", Wrench],
  ["images", "Images", "图像", Images],
  ["top-apps", "Top Apps", "热门应用", Blocks],
] as const;
const modalityIcons = [
  Type,
  Image,
  Blocks,
  ArrowDownUp,
  Video,
  AudioLines,
  Mic,
  Layers,
];
const modalityEn = [
  "Text",
  "Image Output",
  "Embeddings",
  "Rerank",
  "Video",
  "Speech",
  "Transcription",
  "Batch",
];
const modalityZh = [
  "文本",
  "图像生成",
  "嵌入",
  "重排序",
  "视频",
  "语音生成",
  "语音转写",
  "批处理",
];
export function RankingsReference({
  rankings,
  modelWeekly,
  modelTrend,
  initialModality = "text",
  initialSource = "openrouter",
  initialFilter = "",
  initialOpenness = "all",
  initialMetric = "tokens",
  initialPeriod = "week",
  onSelectionChange,
  onFiltersChange,
}: Props) {
  const { locale } = useI18n();
  const tx = (en: string, zh: string) => (locale.startsWith("zh") ? zh : en);
  const [modality, setModality] = useState(initialModality);
  const [source, setSource] = useState(initialSource);
  const [section, setSection] = useState("top-models");
  const [scale, setScale] = useState<"linear" | "log">("linear");
  const [period, setPeriod] = useState(initialPeriod);
  const [showAll, setShowAll] = useState(false);
  const [metric, setMetric] = useState(initialMetric);
  const [openness, setOpenness] = useState(initialOpenness);
  const [taskMetric, setTaskMetric] = useState("spend");
  const [harness, setHarness] = useState(
    snapshot.cost.harnesses[0]?.label ?? "",
  );
  const [costSort, setCostSort] = useState("asc");
  const [showAllCosts, setShowAllCosts] = useState(false);
  const [fastMetric, setFastMetric] = useState("throughput");
  const [filter, setFilter] = useState(initialFilter);
  const [chartChoices, setChartChoices] = useState<Record<string, string>>({
    languages: "language:English",
    programming: "programming:Python",
    context: "context:10K",
  });
  const [percent, setPercent] = useState<Record<string, boolean>>({
    "market-share": true,
    languages: true,
    programming: true,
    tools: true,
    images: true,
  });
  const isPublic = source === "openrouter";
  const sections =
    modality === "text"
      ? sectionDefs
      : sectionDefs.filter((s) =>
          ["top-models", "leaderboard", "market-share", "benchmarks"].includes(
            s[0],
          ),
        );
  const empty = tx(
    "No usage data for this selection yet.",
    "此筛选条件下暂无用量数据。",
  );
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((e) => e.isIntersecting);
        if (entry) setSection(entry.target.id);
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    document
      .querySelectorAll(".rank-ref-section")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [modality]);
  function changeSelection(nextModality: RankingModality, nextSource = source) {
    setModality(nextModality);
    setSource(nextSource);
    setShowAll(false);
    setOpenness("all");
    setSection("top-models");
    onSelectionChange?.(nextModality, nextSource);
  }
  useEffect(() => {
    setModality(initialModality);
    setSource(initialSource);
    setFilter(initialFilter);
    setOpenness(initialOpenness);
    setMetric(initialMetric);
    setPeriod(initialPeriod);
  }, [
    initialFilter,
    initialMetric,
    initialModality,
    initialOpenness,
    initialPeriod,
    initialSource,
  ]);
  const localModelIds = useMemo(
    () =>
      new Set(
        gatewayModels
          .filter((m) =>
            modality === "text"
              ? (m.capabilities.output as readonly string[]).includes("text")
              : (m.capabilities.output as readonly string[]).includes(modality),
          )
          .map((m) => m.id),
      ),
    [modality],
  );
  const points: ChartPoint[] = isPublic
    ? (snapshot.charts[modality === "text" ? "chart" : modality] ?? [])
    : modelWeekly.weekLabels.map((x, i) => ({
        x: `0000-${x}`,
        ys: Object.fromEntries(
          modelWeekly.models
            .filter((m) => localModelIds.has(m.model))
            .map((m) => [m.model, m.weekly[i] ?? 0]),
        ),
      }));
  const rows = useMemo(() => {
    if (!isPublic)
      return rankings
        .filter((r) => localModelIds.has(r.model))
        .map((r) => ({
          id: r.model,
          value: metric === "tokens" ? r.totalTokens : r.requests,
          change: modelTrend.find((m) => m.model === r.model)?.pct ?? null,
        }));
    return (
      snapshot.leaderboards[
        modality === "text" ? period : `${modality}-${period}`
      ] ?? []
    ).map((r) => ({
      id: r.model_permaslug,
      value:
        modality === "text" && metric === "tokens"
          ? r.total_prompt_tokens + r.total_completion_tokens
          : r.count,
      change: r.change === null ? null : r.change * 100,
    }));
  }, [
    isPublic,
    rankings,
    localModelIds,
    metric,
    modelTrend,
    modality,
    period,
    points,
  ]);
  const ranked = [...rows]
    .filter(
      (row) =>
        openness === "all" || snapshot.modelOpenness[row.id] === openness,
    )
    .filter((r) =>
      `${r.id} ${modelLabel(r.id)}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    )
    .sort((a, b) => b.value - a.value);
  const subtitle = tx(
    "Live LLM rankings by real-world usage. Models are ranked by tokens processed through the OpenRouter API by millions of developers.",
    "基于真实用量的大语言模型排名，按数百万开发者通过 OpenRouter API 处理的 Token 数量排序。",
  );
  const labelModality = tx(
    modalityEn[modalities.indexOf(modality)],
    modalityZh[modalities.indexOf(modality)],
  );
  function heading(id: (typeof sectionDefs)[number][0], description?: string) {
    const item = sectionDefs.find((s) => s[0] === id)!;
    const Icon = item[3];
    return (
      <div className="rank-ref-section-heading">
        <h2>
          <Icon size={17} />
          {tx(item[1], item[2])}
        </h2>
        {description && <p>{description}</p>}
      </div>
    );
  }
  function percentageControl(id: string) {
    return (
      <div
        className="rank-ref-segment"
        role="group"
        aria-label={tx("Chart display", "图表显示")}
      >
        <button
          data-slot="rankings-control"
          aria-pressed={!percent[id]}
          onClick={() => setPercent((s) => ({ ...s, [id]: false }))}
        >
          {tx("Absolute", "绝对值")}
        </button>
        <button
          data-slot="rankings-control"
          aria-pressed={!!percent[id]}
          onClick={() => setPercent((s) => ({ ...s, [id]: true }))}
        >
          {tx("Percentage", "百分比")}
        </button>
      </div>
    );
  }
  function modelLink(id: string) {
    const local = gatewayModels.find((m) => m.id === id);
    return (
      <a
        href={
          isPublic
            ? `https://openrouter.ai${snapshot.modelLinks[id]?.href ?? "/" + id}`
            : `/models?q=${encodeURIComponent(local?.id ?? id)}`
        }
        target={isPublic ? "_blank" : undefined}
        rel={isPublic ? "noreferrer" : undefined}
      >
        {modelLabel(id)}
      </a>
    );
  }
  return (
    <main className="rank-ref">
      <nav
        className="rank-ref-modalities"
        aria-label={tx("Ranking modality", "排行模态")}
      >
        {modalities.map((m, i) => {
          const Icon = modalityIcons[i];
          return (
            <button
              data-slot="rankings-control"
              key={m}
              aria-current={modality === m ? "page" : undefined}
              onClick={() => changeSelection(m)}
            >
              <Icon size={17} />
              {tx(modalityEn[i], modalityZh[i])}
            </button>
          );
        })}
      </nav>
      <div className="rank-ref-layout">
        <nav
          className="rank-ref-sidebar"
          aria-label={tx("Rankings sections", "排行章节")}
        >
          {sections.map(([id, en, zh, Icon]) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={section === id ? "location" : undefined}
              onClick={() => setSection(id)}
            >
              <Icon size={16} />
              {tx(en, zh)}
            </a>
          ))}
        </nav>
        <div className="rank-ref-content">
          <header className="rank-ref-intro">
            <h1>
              {modality === "text"
                ? tx("AI Model Rankings", "AI 模型排行")
                : `${labelModality} ${tx("Model Rankings", "模型排行")}`}
            </h1>
            <p>
              {isPublic
                ? subtitle
                : tx(
                    "Model rankings by real usage on this WheelRouter. The local window covers the last 30 completed UTC days.",
                    "基于此 WheelRouter 的真实用量排名，统计最近 30 个完整 UTC 日。",
                  )}{" "}
              <a
                href={
                  isPublic
                    ? `https://openrouter.ai/models?output_modalities=${modality === "batch" ? "text" : modality}`
                    : `/models?capability=${modality}`
                }
                target={isPublic ? "_blank" : undefined}
                rel={isPublic ? "noreferrer" : undefined}
              >
                {tx(
                  `View all ${modality === "image" ? "image output" : modality} models`,
                  `查看所有${labelModality}模型`,
                )}
              </a>
            </p>
            <div className="rank-ref-source">
              <p>
                {isPublic
                  ? `${tx("Usage data through", "用量数据截至")} ${snapshot.through}`
                  : tx("Local gateway usage", "本网关用量")}
              </p>
              <label>
                {tx("Source", "来源")}{" "}
                <select
                  aria-label={tx("Rankings source", "排行数据来源")}
                  value={source}
                  onChange={(e) =>
                    changeSelection(
                      modality,
                      e.target.value === "gateway" ? "gateway" : "openrouter",
                    )
                  }
                >
                  <option value="openrouter">
                    OpenRouter · {tx("public snapshot", "公开快照")}
                  </option>
                  <option value="gateway">
                    WheelRouter · {tx("local usage", "本地用量")}
                  </option>
                </select>
              </label>
            </div>
          </header>
          <section id="top-models" className="rank-ref-section rank-ref-top">
            {heading(
              "top-models",
              isPublic
                ? tx(
                    `Weekly ${modality === "text" ? "token usage" : "request volume"} of models across OpenRouter`,
                    `OpenRouter 模型每周${modality === "text" ? "Token 用量" : "请求量"}`,
                  )
                : tx(
                    "Weekly model token usage on this gateway",
                    "此网关模型每周 Token 用量",
                  ),
            )}
            <div className="rank-ref-chart-controls">
              {modality === "text" && (
                <div
                  className="rank-ref-segment"
                  role="group"
                  aria-label={tx("Chart scale", "图表刻度")}
                >
                  {(["linear", "log"] as const).map((s) => (
                    <button
                      data-slot="rankings-control"
                      key={s}
                      aria-pressed={scale === s}
                      onClick={() => setScale(s)}
                    >
                      {s === "linear"
                        ? tx("Linear", "线性")
                        : tx("Log", "对数")}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <RankingsChart
              points={points}
              label={tx("Weekly model usage", "模型每周用量")}
              scale={scale}
              empty={empty}
            />
          </section>
          <section id="leaderboard" className="rank-ref-section">
            {heading(
              "leaderboard",
              tx(
                "Compare the most popular models by usage.",
                "按用量比较最受欢迎的模型。",
              ),
            )}
            <div className="rank-ref-filters">
              {isPublic && (
                <select
                  aria-label={tx("Model openness", "模型开放性")}
                  value={openness}
                  onChange={(e) => {
                    const next = e.target.value as "all" | "open" | "closed";
                    setOpenness(next);
                    onFiltersChange?.({ openness: next });
                  }}
                >
                  <option value="all">{tx("All models", "全部模型")}</option>
                  <option value="open">{tx("Open models", "开放模型")}</option>
                  <option value="closed">
                    {tx("Closed models", "封闭模型")}
                  </option>
                </select>
              )}
              <input
                type="search"
                aria-label={tx("Search ranked models", "搜索排行模型")}
                placeholder={tx("Search models...", "搜索模型…")}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  onFiltersChange?.({ filter: e.target.value });
                }}
              />
              {modality === "text" && (
                <>
                  <select
                    aria-label={tx("Ranking metric", "排行指标")}
                    value={metric}
                    onChange={(e) => {
                      const next = e.target.value as "tokens" | "requests";
                      setMetric(next);
                      onFiltersChange?.({ metric: next });
                    }}
                  >
                    <option value="tokens">{tx("Tokens", "Token")}</option>
                    <option value="requests">{tx("Requests", "请求")}</option>
                  </select>
                </>
              )}
              {isPublic && (
                <select
                  aria-label={tx("Ranking period", "排行时间范围")}
                  value={period}
                  onChange={(e) => {
                    const next = e.target.value as "day" | "week" | "month";
                    setPeriod(next);
                    setShowAll(false);
                    onFiltersChange?.({ period: next });
                  }}
                >
                  <option value="day">{tx("Today", "今日")}</option>
                  <option value="week">{tx("This Week", "本周")}</option>
                  <option value="month">{tx("This Month", "本月")}</option>
                </select>
              )}
            </div>
            {ranked.length ? (
              <>
                <ol className="rank-ref-leaderboard">
                  {(showAll ? ranked : ranked.slice(0, 10)).map((r, i) => (
                    <li key={r.id}>
                      <span>{i + 1}.</span>
                      <div>
                        <strong>{modelLink(r.id)}</strong>
                        <small>{r.id.split("/")[0]}</small>
                      </div>
                      <div className="rank-ref-value">
                        {compactNumber(r.value)}
                        <small
                          className={
                            r.change !== null && r.change >= 0
                              ? "positive"
                              : "negative"
                          }
                        >
                          {r.change === null
                            ? "—"
                            : `${r.change >= 0 ? "+" : ""}${r.change.toFixed(1)}%`}
                        </small>
                      </div>
                    </li>
                  ))}
                </ol>
                {ranked.length > 10 && (
                  <button
                    className="rank-ref-more"
                    data-slot="rankings-control"
                    onClick={() => setShowAll(!showAll)}
                  >
                    {showAll
                      ? tx("Show less", "收起")
                      : tx("Show more", "显示更多")}
                  </button>
                )}
              </>
            ) : (
              <div className="rank-ref-empty">{empty}</div>
            )}
          </section>
          {modality === "text" && (
            <>
              <section id="tasks" className="rank-ref-section">
                {heading(
                  "tasks",
                  tx(
                    "Share of model usage by task over the last 30 days.",
                    "最近 30 天不同任务的模型用量份额。",
                  ),
                )}
                <div className="rank-ref-filters">
                  <select
                    aria-label={tx("Task metric", "任务指标")}
                    value={taskMetric}
                    onChange={(e) => setTaskMetric(e.target.value)}
                  >
                    <option value="spend">
                      {tx("Share of spend", "支出份额")}
                    </option>
                    <option value="tokens">
                      {tx("Share of tokens", "Token 份额")}
                    </option>
                  </select>
                </div>
                {isPublic ? (
                  <div className="rank-ref-tasks">
                    {snapshot.tasks[taskMetric].tasks
                      .slice(0, 12)
                      .map((task) => (
                        <article
                          key={task.tag}
                          style={{
                            flexGrow: Math.max(task.spendShareOfTotal * 100, 3),
                          }}
                        >
                          <h3>
                            {task.tag.split(":").at(-1)?.replace(/_/g, " ")}
                          </h3>
                          <strong>
                            {(task.spendShareOfTotal * 100).toFixed(1)}%
                          </strong>
                          {task.models.slice(0, 3).map((m) => (
                            <small key={m.model}>
                              {modelLabel(m.model)}{" "}
                              <b>{(m.share * 100).toFixed(1)}%</b>
                            </small>
                          ))}
                        </article>
                      ))}
                  </div>
                ) : (
                  <p className="rank-ref-empty">
                    {tx(
                      "Task categories are not recorded for local requests.",
                      "本地请求尚未记录任务分类。",
                    )}
                  </p>
                )}
              </section>
              <section id="session-cost" className="rank-ref-section">
                {heading(
                  "session-cost",
                  tx(
                    "What one coding-agent session typically costs (paid usage), by session length.",
                    "编程智能体的单次会话典型费用（付费用量），按会话长度分类。",
                  ),
                )}
                {isPublic ? (
                  <>
                    <div className="rank-ref-cost-toolbar">
                      <div
                        className="rank-ref-app-tabs"
                        role="tablist"
                        aria-label={tx("Session app", "会话应用")}
                      >
                        {snapshot.cost.harnesses.map((h) => (
                          <button
                            key={h.label}
                            data-slot="rankings-control"
                            role="tab"
                            aria-selected={harness === h.label}
                            onClick={() => {
                              setHarness(h.label);
                              setShowAllCosts(false);
                            }}
                          >
                            {h.label}
                          </button>
                        ))}
                      </div>
                      <select
                        aria-label={tx("Cost sort order", "费用排序")}
                        value={costSort}
                        onChange={(e) => setCostSort(e.target.value)}
                      >
                        <option value="asc">
                          {tx("Lowest → Highest Cost", "费用从低到高")}
                        </option>
                        <option value="desc">
                          {tx("Highest → Lowest Cost", "费用从高到低")}
                        </option>
                      </select>
                    </div>
                    <SessionCostChart
                      models={[
                        ...(snapshot.cost.harnesses.find(
                          (h) => h.label === harness,
                        )?.models ?? []),
                      ]
                        .sort(
                          (a, b) =>
                            (Math.min(...a.points.map((p) => p.medianUsd)) -
                              Math.min(...b.points.map((p) => p.medianUsd))) *
                            (costSort === "asc" ? 1 : -1),
                        )
                        .slice(0, showAllCosts ? undefined : 10)}
                    />
                    <button
                      data-slot="rankings-control"
                      className="rank-ref-more"
                      onClick={() => setShowAllCosts(!showAllCosts)}
                    >
                      {showAllCosts
                        ? tx("Show less", "收起")
                        : tx("Show more", "显示更多")}
                    </button>
                  </>
                ) : (
                  <p className="rank-ref-empty">
                    {tx(
                      "Session-level cost medians are not available for local usage.",
                      "本地用量暂无会话成本中位数统计。",
                    )}
                  </p>
                )}
              </section>
            </>
          )}
          <section id="market-share" className="rank-ref-section">
            {heading(
              "market-share",
              tx(
                "Compare model authors by measured usage.",
                "按已统计用量比较模型开发者。",
              ),
            )}
            <div className="rank-ref-chart-controls">
              {percentageControl("market-share")}
            </div>
            <RankingsChart
              points={aggregateAuthors(points)}
              label={tx("Model author market share", "模型开发者市场份额")}
              scale={percent["market-share"] ? "percentage" : "linear"}
              empty={empty}
              legend
            />
          </section>
          <section id="benchmarks" className="rank-ref-section">
            {heading(
              "benchmarks",
              tx(
                "Artificial Analysis Intelligence Index. Scores are independent of gateway traffic.",
                "Artificial Analysis 智能指数。该分数独立于网关用量。",
              ),
            )}
            {isPublic && modality === "text" ? (
              <BenchmarkScatter
                points={snapshot.benchmarks
                  .filter(
                    (b) =>
                      typeof snapshot.benchmarkPrices[b.permaslug] === "number",
                  )
                  .map((b) => ({
                    id: b.permaslug,
                    label: b.aa_name,
                    score: b.score,
                    price: snapshot.benchmarkPrices[b.permaslug],
                    requestCost: snapshot.benchmarkRequestCosts[b.permaslug],
                  }))}
              />
            ) : (
              <p className="rank-ref-empty">
                {tx(
                  "No benchmark snapshot for this selection.",
                  "此筛选条件下暂无基准测试快照。",
                )}
              </p>
            )}
            <a
              className="rank-ref-text-link"
              href="https://openrouter.ai/rankings#benchmarks"
              target="_blank"
              rel="noreferrer"
            >
              {tx("View all benchmarks", "查看全部基准测试")} ↗
            </a>
          </section>
          {modality === "text" && (
            <>
              <section id="fastest" className="rank-ref-section">
                {heading(
                  "fastest",
                  tx(
                    "Median latency and throughput measured by OpenRouter.",
                    "OpenRouter 测量的延迟和吞吐量中位数。",
                  ),
                )}
                {isPublic ? (
                  <>
                    <div className="rank-ref-filters">
                      <select
                        aria-label={tx("Performance metric", "性能指标")}
                        value={fastMetric}
                        onChange={(e) => setFastMetric(e.target.value)}
                      >
                        <option value="throughput">
                          {tx("Throughput", "吞吐量")}
                        </option>
                        <option value="latency">{tx("Latency", "延迟")}</option>
                      </select>
                    </div>
                    <BenchmarkScatter
                      kind={
                        fastMetric === "throughput" ? "throughput" : "latency"
                      }
                      lowerBetter={fastMetric === "latency"}
                      points={snapshot.performance.map((m) => ({
                        id: m.id,
                        label: m.name,
                        score:
                          fastMetric === "throughput"
                            ? m.p50_throughput
                            : m.p50_latency,
                        price:
                          snapshot.benchmarkPrices[m.id] ??
                          (fastMetric === "throughput"
                            ? m.best_throughput_price
                            : m.best_latency_price),
                        provider:
                          fastMetric === "throughput"
                            ? m.best_throughput_provider
                            : m.best_latency_provider,
                      }))}
                    />
                  </>
                ) : (
                  <p className="rank-ref-empty">
                    {tx(
                      "Median latency and throughput are not collected locally.",
                      "本地尚未统计延迟和吞吐量中位数。",
                    )}
                  </p>
                )}
              </section>
              {(
                [
                  "languages",
                  "programming",
                  "context",
                  "tools",
                  "images",
                ] as const
              ).map((id) => (
                <section id={id} className="rank-ref-section" key={id}>
                  {heading(
                    id,
                    tx(
                      "Model usage across OpenRouter for the selected category.",
                      "所选类别在 OpenRouter 上的模型用量。",
                    ),
                  )}
                  <div className="rank-ref-filters">
                    {id === "languages" && (
                      <select
                        aria-label={tx("Language", "语言")}
                        value={chartChoices[id]}
                        onChange={(e) =>
                          setChartChoices((c) => ({
                            ...c,
                            [id]: e.target.value,
                          }))
                        }
                      >
                        {[...snapshot.options.languages].sort().map((name) => (
                          <option key={name} value={`language:${name}`}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                    {id === "programming" && (
                      <select
                        aria-label={tx("Programming language", "编程语言")}
                        value={chartChoices[id]}
                        onChange={(e) =>
                          setChartChoices((c) => ({
                            ...c,
                            [id]: e.target.value,
                          }))
                        }
                      >
                        {snapshot.options.programming.map((name) => (
                          <option key={name} value={`programming:${name}`}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                    {id === "context" && (
                      <select
                        aria-label={tx("Context length", "上下文长度")}
                        value={chartChoices[id]}
                        onChange={(e) =>
                          setChartChoices((c) => ({
                            ...c,
                            [id]: e.target.value,
                          }))
                        }
                      >
                        {snapshot.options.context.map((name, index) => (
                          <option key={name} value={`context:${name}`}>
                            {index === 0
                              ? "< 1K"
                              : `${snapshot.options.context[index - 1]} – ${name}`}
                          </option>
                        ))}
                      </select>
                    )}
                    {percentageControl(id)}
                  </div>
                  <RankingsChart
                    points={
                      isPublic
                        ? (snapshot.charts[chartChoices[id] ?? id] ?? [])
                        : []
                    }
                    label={tx(
                      sectionDefs.find((s) => s[0] === id)![1],
                      sectionDefs.find((s) => s[0] === id)![2],
                    )}
                    scale={percent[id] ? "percentage" : "linear"}
                    empty={
                      isPublic
                        ? empty
                        : tx(
                            "This breakdown is not measured in local usage.",
                            "本地用量尚未统计此维度。",
                          )
                    }
                    legend
                  />
                </section>
              ))}
              <section id="top-apps" className="rank-ref-section">
                {heading(
                  "top-apps",
                  tx(
                    "Discover the most popular apps and agents.",
                    "发现最受欢迎的应用与智能体。",
                  ),
                )}
                <a className="rank-ref-text-link" href="/apps">
                  {tx("View app & agent rankings", "查看应用与智能体排行")} →
                </a>
              </section>
            </>
          )}
          <section className="rank-ref-methodology">
            <h2>{tx("How these rankings are measured", "这些排名如何统计")}</h2>
            <p>
              {isPublic
                ? tx(
                    "Source: OpenRouter public rankings, CC BY 4.0. This is a captured public dataset, not traffic processed by this WheelRouter. Charts and layout are adapted; the latest week may be incomplete.",
                    "来源：OpenRouter 公开排行，CC BY 4.0 许可。此处为公开数据快照，不代表此 WheelRouter 处理的流量。图表和布局经过适配，最新一周可能尚未完整。",
                  )
                : tx(
                    "Local data aggregates the last 30 completed UTC days. Only recorded usage is shown; unavailable breakdowns remain empty.",
                    "本地数据汇总最近 30 个完整 UTC 日，只显示已记录用量，未统计的维度保留为空。",
                  )}
            </p>
            {isPublic ? (
              <p>
                <a href={snapshot.source} target="_blank" rel="noreferrer">
                  OpenRouter
                </a>{" "}
                ·{" "}
                <a href={snapshot.license} target="_blank" rel="noreferrer">
                  CC BY 4.0
                </a>{" "}
                · {tx("Snapshot captured", "快照采集于")}{" "}
                {snapshot.fetchedAt.slice(0, 10)} ·{" "}
                <a
                  href="https://openrouter.ai/docs/cookbook/administration/data-api"
                  target="_blank"
                  rel="noreferrer"
                >
                  Data API
                </a>
              </p>
            ) : (
              <p>
                <a href="/datasets#rankings-daily">
                  {tx("Export usage dataset", "导出用量数据")}
                </a>{" "}
                · <a href="/docs">{tx("Documentation", "文档")}</a>
              </p>
            )}
            <nav aria-label={tx("Developer resources", "开发者资源")}>
              <a href="/playground">{tx("Playground", "调试台")}</a>
              {" · "}
              <a href="/examples">{tx("Examples", "示例")}</a>
              {" · "}
              <a href="/pricing">{tx("Pricing", "价格")}</a>
              {" · "}
              <a href="/api-reference">{tx("API Reference", "API 参考")}</a>
              {" · "}
              <a href="/openapi.json">OpenAPI JSON</a>
              {" · "}
              <a href="/openapi.yaml">OpenAPI YAML</a>
            </nav>
          </section>
        </div>
      </div>
    </main>
  );
}
