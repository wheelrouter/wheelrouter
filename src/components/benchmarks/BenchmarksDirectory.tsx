import {
  ArrowUpRight,
  Bot,
  Brain,
  ChevronRight,
  Code2,
  Image,
  Search,
  Trophy,
  Coins,
  Zap,
  Images,
} from "lucide-react";
import type { KeyboardEvent } from "react";
import { useI18n } from "#/lib/i18n";
import { buildLocaleHref } from "#/lib/locale-href";
import {
  benchmarkCategories,
  benchmarkCopy,
  benchmarkSnapshot,
  filterBenchmarks,
  type BenchmarkCategory,
  type BenchmarkMetric,
} from "./benchmarks-data";

function Metric({
  metric,
  label,
}: {
  metric: BenchmarkMetric | null;
  label: string;
}) {
  if (!metric)
    return (
      <div className="bm-metric">
        <span className="bm-mobile-label">{label}</span>
        <strong>—</strong>
      </div>
    );
  return (
    <div className="bm-metric">
      <span className="bm-mobile-label">{label}</span>
      <strong>{metric.value}</strong>
      {metric.labels.map((name, i) => (
        <div className="bm-model" key={`${name}-${i}`} title={name}>
          {metric.icons[i]?.src && (
            <img
              src={metric.icons[i].src}
              alt=""
              width={16}
              height={16}
              loading="lazy"
              onError={(event) => {
                event.currentTarget.style.visibility = "hidden";
              }}
            />
          )}
          <span>{name}</span>
        </div>
      ))}
    </div>
  );
}

export function BenchmarksDirectory({
  category = "all",
  onCategoryChange,
}: {
  category?: BenchmarkCategory;
  onCategoryChange?: (category: BenchmarkCategory) => void;
}) {
  const { locale: rawLocale } = useI18n();
  const locale = rawLocale === "zh-CN" ? "zh-CN" : "en";
  const c = benchmarkCopy[locale];
  const rows = filterBenchmarks(category);
  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
  function href(pathname: string) {
    return buildLocaleHref({ pathname, searchStr: "", hash: "" }, locale);
  }
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % benchmarkCategories.length
        : event.key === "ArrowLeft"
          ? (index + benchmarkCategories.length - 1) %
            benchmarkCategories.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? benchmarkCategories.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    onCategoryChange?.(benchmarkCategories[next]);
    document
      .getElementById(`bm-category-${benchmarkCategories[next]}`)
      ?.focus();
  }
  return (
    <div className="bm-shell">
      <main className="bm-directory">
        <section className="bm-intro">
          <div>
            <h1>{c.title}</h1>
            <p className="bm-description">{c.description}</p>
            <p className="bm-stats">
              <span>
                <strong>{benchmarkSnapshot.rows.length}</strong> {c.count}
              </span>
              <i aria-hidden="true" />
              <span>
                <strong>
                  {new Intl.NumberFormat(locale).format(
                    benchmarkSnapshot.evaluationCount,
                  )}
                </strong>{" "}
                {c.evaluations}
              </span>
              <i aria-hidden="true" />
              <span>
                {c.lastRun}{" "}
                <strong>{formatDate(benchmarkSnapshot.lastRun)}</strong>
              </span>
            </p>
          </div>
          <a
            className="bm-api-card"
            href="https://openrouter.ai/docs/api/api-reference/benchmarks/list-benchmarks"
            target="_blank"
            rel="noreferrer"
          >
            <div>
              <Code2 size={16} />
              <strong>{c.api}</strong>
              <ArrowUpRight size={15} />
            </div>
            <p>{c.apiBody}</p>
          </a>
        </section>
        <nav className="bm-filters" aria-label={c.filter} role="tablist">
          {benchmarkCategories.map((value, i) => (
            <button
              data-slot="benchmark-control"
              type="button"
              role="tab"
              id={`bm-category-${value}`}
              data-category={value}
              aria-controls="bm-results"
              aria-selected={category === value}
              tabIndex={category === value ? 0 : -1}
              className={category === value ? "is-active" : ""}
              key={value}
              onClick={() => onCategoryChange?.(value)}
              onKeyDown={(event) => onTabKey(event, i)}
            >
              {i > 0 &&
                (() => {
                  const Icon = [Bot, Image, Brain, Search][i - 1];
                  return <Icon size={14} />;
                })()}
              {c.categories[i]}
            </button>
          ))}
        </nav>
        <div
          id="bm-results"
          role="tabpanel"
          aria-labelledby={`bm-category-${category}`}
          tabIndex={0}
        >
          {benchmarkCategories.slice(1).map((group, index) => {
            const groupRows = rows.filter((row) => row.category === group);
            if (!groupRows.length) return null;
            const Icon = [Bot, Image, Brain, Search][index];
            return (
              <section
                className="bm-group"
                data-category={group}
                key={group}
                aria-labelledby={`bm-heading-${group}`}
              >
                <h2 id={`bm-heading-${group}`}>
                  <Icon size={20} />
                  {c.groups[index]}
                </h2>
                {group === "media" && (
                  <p className="bm-group-description">{c.media}</p>
                )}
                <div className="bm-table">
                  <div className="bm-columns" aria-hidden="true">
                    <span>{c.columns[0]}</span>
                    <span>
                      {group === "media" ? (
                        <Images size={14} />
                      ) : (
                        <Trophy size={14} />
                      )}
                      {group === "media" ? c.samples : c.columns[1]}
                    </span>
                    <span>
                      <Coins size={14} />
                      {c.columns[2]}
                    </span>
                    <span>
                      <Zap size={14} />
                      {c.columns[3]}
                    </span>
                  </div>
                  {groupRows.map((row) => (
                    <a
                      href={row.href}
                      target="_blank"
                      rel="noreferrer"
                      className="bm-row"
                      key={row.id}
                      title={c.details}
                    >
                      <div className="bm-summary">
                        <h3>
                          {locale === "zh-CN" && row.id === "media/images"
                            ? "图像"
                            : locale === "zh-CN" && row.id === "media/videos"
                              ? "视频"
                              : row.title}
                          <ChevronRight size={15} />
                        </h3>
                        <p>{c.descriptions[row.id] ?? row.description}</p>
                        <div className="bm-row-meta">
                          <span>
                            <strong>{row.modelCount}</strong> {c.models}
                          </span>
                          {row.lastRun && (
                            <>
                              <i aria-hidden="true" />
                              <span>
                                {c.lastRun}{" "}
                                <strong>{formatDate(row.lastRun)}</strong>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      {row.samples.length ? (
                        <div className="bm-samples">
                          <span className="bm-mobile-label">{c.samples}</span>
                          <div>
                            {row.samples.map((sample) => (
                              <img
                                src={sample.src ?? undefined}
                                alt={sample.alt}
                                width={32}
                                height={32}
                                loading="lazy"
                                key={sample.src}
                              />
                            ))}
                          </div>
                        </div>
                      ) : (
                        <Metric metric={row.quality} label={c.columns[1]} />
                      )}
                      <Metric metric={row.value} label={c.columns[2]} />
                      <Metric metric={row.speed} label={c.columns[3]} />
                    </a>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        <footer className="bm-footer">
          <p>
            {c.footerStart} <a href={href("/rankings")}>{c.rankings}</a> {c.and}{" "}
            <a href={href("/models")}>{c.modelsLink}</a>.
          </p>
          <p className="bm-source">
            <a href={benchmarkSnapshot.source} target="_blank" rel="noreferrer">
              {c.source}
              <ArrowUpRight size={11} />
            </a>{" "}
            · {c.captured} {formatDate(benchmarkSnapshot.capturedAt)}
          </p>
        </footer>
      </main>
    </div>
  );
}
