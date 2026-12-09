import { useState } from "react";
import { useI18n } from "#/lib/i18n";
import { compactNumber, modelLabel, formatRankingUsd } from "./rankings-data";
export function BenchmarkScatter({
  points,
  kind = "benchmark",
  lowerBetter = false,
}: {
  points: Array<{
    id: string;
    label: string;
    score: number;
    price: number;
    requestCost?: number;
    provider?: string;
  }>;
  kind?: "benchmark" | "throughput" | "latency";
  lowerBetter?: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale.startsWith("zh");
  const [selected, setSelected] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string[]>([]);
  const [priceAxis, setPriceAxis] = useState("input");
  const [pareto, setPareto] = useState(false);
  const ranked = points
    .filter((p) => Number.isFinite(p.score) && Number.isFinite(p.price))
    .sort((a, b) => (lowerBetter ? a.score - b.score : b.score - a.score));
  const shown = [
    ...ranked.slice(0, 20),
    ...ranked.slice(20).filter((p) => pinned.includes(p.id)),
  ].filter((p) => priceAxis === "input" || typeof p.requestCost === "number");
  const price = (p: (typeof points)[number]) =>
    priceAxis === "request" ? (p.requestCost ?? p.price) : p.price;
  const maxPrice = Math.max(...shown.map(price), 1),
    maxScore = Math.ceil(Math.max(...shown.map((p) => p.score), 1) / 10) * 10;
  const active = shown.find((p) => p.id === selected);
  const frontier = shown
    .filter(
      (p) =>
        !shown.some(
          (other) =>
            price(other) <= price(p) &&
            (lowerBetter ? other.score <= p.score : other.score >= p.score) &&
            (price(other) < price(p) || other.score !== p.score),
        ),
    )
    .sort((a, b) => price(a) - price(b));
  const scoreLabel =
    kind === "benchmark"
      ? zh
        ? "智能指数分数"
        : "Intelligence Index Score"
      : kind === "throughput"
        ? zh
          ? "吞吐量（Token / 秒）"
          : "Throughput (tokens / sec)"
        : zh
          ? "延迟（毫秒）"
          : "Latency (ms)";
  return (
    <>
      <div className="rank-ref-filters">
        <select
          aria-label={zh ? "横轴指标" : "X-axis metric"}
          value={priceAxis}
          onChange={(e) => setPriceAxis(e.target.value)}
        >
          <option value="input">
            {zh ? "加权平均输入价格" : "Weighted Avg Input Price"}
          </option>
          {kind === "benchmark" && (
            <option value="request">
              {zh ? "每次请求费用" : "Cost per request"}
            </option>
          )}
        </select>
        <select
          aria-label={zh ? "纵轴指标" : "Y-axis metric"}
          value="score"
          onChange={() => {}}
        >
          <option value="score">{scoreLabel}</option>
        </select>
        <label className="rank-ref-pareto">
          <input
            type="checkbox"
            checked={pareto}
            onChange={(e) => setPareto(e.target.checked)}
          />
          {zh ? "显示帕累托前沿" : "Show Pareto"}
        </label>
      </div>
      <div className="rank-ref-scatter">
        <div className="rank-ref-scatter-toolbar">
          <span>
            {zh
              ? "已绘制前 20 个 · 搜索以固定最多 5 个"
              : "Top 20 plotted · Search to pin up to 5"}
          </span>
          <select
            aria-label={zh ? "查找模型" : "Find a model"}
            value=""
            disabled={pinned.length >= 5}
            onChange={(e) =>
              setPinned((p) =>
                p.includes(e.target.value) ? p : [...p, e.target.value],
              )
            }
          >
            <option value="">{zh ? "查找模型…" : "Find a model…"}</option>
            {ranked
              .filter((p) => !pinned.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
          </select>
        </div>
        {pinned.length > 0 && (
          <div className="rank-ref-pins">
            {pinned.map((id) => (
              <button
                key={id}
                data-slot="rankings-control"
                onClick={() => setPinned((p) => p.filter((v) => v !== id))}
              >
                {points.find((p) => p.id === id)?.label} ×
              </button>
            ))}
          </div>
        )}
        <div
          className="rank-ref-scatter-plot"
          tabIndex={0}
          role="region"
          aria-label={zh ? "可横向滚动的散点图" : "Scrollable scatter chart"}
        >
          <svg
            role="img"
            aria-label={
              zh
                ? `${scoreLabel}与输入价格`
                : `${scoreLabel} versus input price`
            }
            viewBox="0 0 900 400"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line
                  x1="65"
                  x2="870"
                  y1={340 - t * 300}
                  y2={340 - t * 300}
                  stroke="#ededf1"
                  strokeDasharray="3 4"
                />
                <line
                  x1={65 + t * 805}
                  x2={65 + t * 805}
                  y1="40"
                  y2="340"
                  stroke="#ededf1"
                  strokeDasharray="3 4"
                />
                <text
                  x="50"
                  y={344 - t * 300}
                  textAnchor="end"
                  className="rank-ref-axis"
                >
                  {Math.round(t * maxScore)}
                </text>
                <text
                  x={65 + t * 805}
                  y="365"
                  textAnchor="middle"
                  className="rank-ref-axis"
                >
                  ${compactNumber(t * maxPrice)}
                </text>
              </g>
            ))}
            <text x="460" y="394" textAnchor="middle" className="rank-ref-axis">
              {priceAxis === "input"
                ? zh
                  ? "输入价格（美元 / 百万 Token）"
                  : "Input price (USD / million tokens)"
                : zh
                  ? "每次请求费用（美元）"
                  : "Cost per request (USD)"}
            </text>
            {pareto && (
              <polyline
                points={frontier
                  .map(
                    (p) =>
                      `${65 + (price(p) / maxPrice) * 805},${340 - (p.score / maxScore) * 300}`,
                  )
                  .join(" ")}
                fill="none"
                stroke="#8b5cf6"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
            )}
            {shown.map((p, i) => (
              <g
                key={p.id}
                tabIndex={0}
                onFocus={() => setSelected(p.id)}
                onBlur={() => setSelected(null)}
                onMouseEnter={() => setSelected(p.id)}
                onMouseLeave={() => setSelected(null)}
                aria-label={`${p.label}: ${p.score}, $${price(p)}`}
              >
                <title>
                  {p.label}: {p.score}, ${price(p)}/M
                </title>
                <circle
                  cx={65 + (price(p) / maxPrice) * 805}
                  cy={340 - (p.score / maxScore) * 300}
                  r={selected === p.id || pinned.includes(p.id) ? 8 : 5}
                  fill={
                    ["#8b5cf6", "#fb923c", "#0ea5e9", "#10b981", "#f472b6"][
                      i % 5
                    ]
                  }
                  opacity=".85"
                />
                {(selected === p.id || pinned.includes(p.id)) && (
                  <text
                    x={Math.min(690, 74 + (price(p) / maxPrice) * 805)}
                    y={334 - (p.score / maxScore) * 300}
                    className="rank-ref-axis"
                  >
                    {p.label.length > 28 ? p.label.slice(0, 26) + "…" : p.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
        {active && (
          <div className="rank-ref-tooltip" role="status">
            <strong>{active.label}</strong>
            <span>
              {scoreLabel} <b>{active.score}</b>
            </span>
            <span>
              {zh ? "输入价格" : "Input price"} <b>${price(active)}/M</b>
            </span>
          </div>
        )}
      </div>
      <ol className="rank-ref-leaderboard">
        {ranked.slice(0, 10).map((p, i) => (
          <li key={p.id}>
            <span>{i + 1}.</span>
            <div>
              <strong>{p.label}</strong>
              <small>
                {p.provider
                  ? `${zh ? "最快服务商" : "Fastest on"} ${p.provider}`
                  : p.id.split("/")[0]}
              </small>
            </div>
            <div className="rank-ref-value">
              {compactNumber(p.score)}
              {kind === "throughput"
                ? " tok/s"
                : kind === "latency"
                  ? " ms"
                  : ""}
              <small>{formatRankingUsd(p.price)}/M</small>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

export function SessionCostChart({
  models,
}: {
  models: Array<{
    model: string;
    points: Array<{ bucket: string; medianUsd: number }>;
  }>;
}) {
  const buckets = [
    ["single", "1 turn", "#2582ed"],
    ["short", "2–9 turns", "#2baa98"],
    ["core", "10–49 turns", "#b18037"],
    ["long", "50+ turns", "#9467cf"],
  ];
  const max = Math.max(
      ...models.flatMap((m) => m.points.map((p) => p.medianUsd)),
      1,
    ),
    min = Math.min(
      ...models.flatMap((m) =>
        m.points.filter((p) => p.medianUsd > 0).map((p) => p.medianUsd),
      ),
      0.001,
    );
  const minPower = Math.floor(Math.log10(min)),
    maxPower = Math.ceil(Math.log10(max));
  const position = (usd: number) =>
    355 +
    ((Math.log10(Math.max(usd, 10 ** minPower)) - minPower) /
      (maxPower - minPower)) *
      495;
  const height = models.length * 54 + 42;
  return (
    <div className="rank-ref-session-chart">
      <div className="rank-ref-session-legend">
        {buckets.map(([bucket, label, color]) => (
          <span key={bucket}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      <div className="rank-ref-comparison">
        <svg
          role="img"
          aria-label="Median session cost by session length"
          viewBox={`0 0 900 ${height}`}
          style={{ height }}
        >
          {Array.from(
            { length: maxPower - minPower + 1 },
            (_, i) => 10 ** (minPower + i),
          ).map((v) => (
            <g key={v}>
              <line
                x1={position(v)}
                x2={position(v)}
                y1="30"
                y2={height}
                stroke="#ededf1"
                strokeDasharray="2 3"
              />
              <text
                x={position(v)}
                y="16"
                textAnchor="middle"
                className="rank-ref-axis"
              >
                {formatRankingUsd(v, true)}
              </text>
            </g>
          ))}
          {models.map((m, i) => {
            const values = m.points.map((p) => p.medianUsd);
            return (
              <g key={m.model}>
                <text x="0" y={i * 54 + 62} className="rank-ref-axis">
                  {i + 1}.
                </text>
                <text
                  x="28"
                  y={i * 54 + 62}
                  className="rank-ref-comparison-label"
                >
                  {modelLabel(m.model).slice(0, 36)}
                </text>
                <line
                  x1={position(Math.min(...values))}
                  x2={position(Math.max(...values))}
                  y1={i * 54 + 56}
                  y2={i * 54 + 56}
                  stroke="#cfd1d6"
                />
                {m.points.map((p) => {
                  const color =
                    buckets.find((b) => b[0] === p.bucket)?.[2] ?? "#777";
                  return (
                    <g
                      key={p.bucket}
                      tabIndex={0}
                      aria-label={`${m.model}, ${p.bucket}: $${p.medianUsd}`}
                    >
                      <title>
                        {m.model} · {p.bucket} · ${p.medianUsd}
                      </title>
                      <circle
                        cx={position(p.medianUsd)}
                        cy={i * 54 + 56}
                        r="5"
                        fill={color}
                      />
                      <text
                        x={position(p.medianUsd)}
                        y={i * 54 + 45}
                        textAnchor="middle"
                        fontSize="10"
                        fill={color}
                      >
                        {formatRankingUsd(p.medianUsd)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
