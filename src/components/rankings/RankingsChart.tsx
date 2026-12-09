import { useState } from "react";
import { useI18n } from "#/lib/i18n";
import {
  chartSegmentHeight,
  compactNumber,
  modelLabel,
  type ChartPoint,
} from "./rankings-data";
const palette = [
  "#fa5db4",
  "#7f65eb",
  "#78972d",
  "#00b8b6",
  "#ffb62d",
  "#ff803e",
  "#ec69c4",
  "#008dff",
  "#38a66a",
  "#94ca2c",
  "#ff685d",
  "#5c87ae",
];
export function RankingsChart({
  points,
  label,
  scale = "linear",
  empty,
  legend = false,
}: {
  points: ChartPoint[];
  label: string;
  scale?: "linear" | "log" | "percentage";
  empty: string;
  legend?: boolean;
}) {
  const { locale } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const ids = [...new Set(points.flatMap((p) => Object.keys(p.ys)))].sort(
    (a, b) => (a === "Others" ? -1 : b === "Others" ? 1 : a.localeCompare(b)),
  );
  const totals = points.map((p) =>
    Object.values(p.ys).reduce((s, n) => s + n, 0),
  );
  const rawMax = Math.max(...totals, 0);
  const magnitude = rawMax > 0 ? 10 ** Math.floor(Math.log10(rawMax)) : 1;
  const max =
    rawMax > 0 ? Math.ceil(rawMax / magnitude / 0.2) * magnitude * 0.2 : 1;
  const graphWidth = 830,
    graphHeight = 270;
  const selectedPoint = points.find((p) => p.x === selected);
  const dateLabel = (date: string, index: number) =>
    date.startsWith("0000-")
      ? date.slice(5)
      : new Date(`${date}T00:00:00Z`).toLocaleDateString(
          locale.startsWith("zh") ? "zh-CN" : "en-US",
          {
            month: "short",
            day: "numeric",
            ...(index === 0 ? { year: "numeric" as const } : {}),
            timeZone: "UTC",
          },
        );
  return (
    <div className="rank-ref-chart">
      <svg
        role="img"
        aria-label={label}
        viewBox="0 0 900 320"
        preserveAspectRatio="none"
      >
        {[0.25, 0.5, 0.75, 1].map((tick) => (
          <text
            key={tick}
            x="45"
            y={285 - tick * graphHeight}
            textAnchor="end"
            className="rank-ref-axis"
          >
            {rawMax === 0
              ? "0"
              : scale === "percentage"
                ? `${tick * 100}%`
                : compactNumber(
                    scale === "log"
                      ? 10 ** (tick * Math.log10(max + 1)) - 1
                      : tick * max,
                  )}
          </text>
        ))}
        <line x1="57" x2="892" y1="285" y2="285" stroke="#eeeeef" />
        {points.map((point, index) => {
          let offset = 0;
          const total = totals[index];
          return (
            <g
              key={point.x}
              tabIndex={0}
              role="graphics-symbol"
              aria-label={`${dateLabel(point.x, index)}: ${compactNumber(total)}`}
              onFocus={() => setSelected(point.x)}
              onBlur={() => setSelected(null)}
              onMouseEnter={() => setSelected(point.x)}
              onMouseLeave={() => setSelected(null)}
            >
              {ids.map((id, colorIndex) => {
                const value = point.ys[id] ?? 0;
                if (value <= 0) return null;
                const height =
                  chartSegmentHeight(value, total, max, scale) * graphHeight;
                offset += height;
                return (
                  <rect
                    key={id}
                    x={57 + (index * graphWidth) / points.length}
                    y={285 - offset}
                    width={Math.max(1, graphWidth / points.length - 1.5)}
                    height={height}
                    fill={palette[colorIndex % palette.length]}
                  >
                    <title>{`${point.x} · ${modelLabel(id)}: ${compactNumber(value)}`}</title>
                  </rect>
                );
              })}
              {(index % Math.max(1, Math.floor(points.length / 10)) === 0 ||
                index === points.length - 1) && (
                <text
                  x={57 + ((index + 0.5) * graphWidth) / points.length}
                  y="308"
                  textAnchor="middle"
                  className="rank-ref-axis"
                >
                  {dateLabel(point.x, index)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {rawMax === 0 && <div className="rank-ref-chart-empty">{empty}</div>}
      {selectedPoint && (
        <div role="status" className="rank-ref-tooltip">
          <strong>{selectedPoint.x}</strong>
          {Object.entries(selectedPoint.ys)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([id, value]) => (
              <span key={id}>
                {modelLabel(id)} <b>{compactNumber(value)}</b>
              </span>
            ))}
        </div>
      )}
      {legend && (
        <div className="rank-ref-legend">
          {ids.slice(0, 10).map((id, i) => (
            <span key={id}>
              <i style={{ background: palette[i % palette.length] }} />
              {modelLabel(id)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
