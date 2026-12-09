import { useState } from "react";
import { DiscoverMediaSections } from "./DiscoverMediaSections";
import { ArrowRight, ArrowLeft, Info, Search } from "lucide-react";
import { ChatModelIcon } from "#/components/chat/ChatModelIcon";
import { useI18n } from "#/lib/i18n";
import { gatewayModels } from "#/lib/ai/models";
import {
  buildUnifiedModelCatalog,
  formatUnifiedModelCatalogPrice,
  type UnifiedModelCatalogRow,
} from "#/lib/ai/unified-model-catalog";
import { openRouterDiscoverySnapshot as snapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import {
  modelCollections,
  modelDetailsHref,
  rankDiscoveryModels,
} from "#/lib/model-discovery-views";

const catalog = buildUnifiedModelCatalog({
  discoveryModels: snapshot.models,
  localModels: gatewayModels,
});
const intelligence = rankDiscoveryModels(snapshot.models, "intelligence_index");
const coding = rankDiscoveryModels(snapshot.models, "coding_index");
const openModels = rankDiscoveryModels(
  snapshot.models,
  "intelligence_index",
  true,
);
const cheapest = catalog.rows
  .filter(
    (m) =>
      m.outputModalities.includes("text") &&
      m.inputPricePerMillionUsd !== null &&
      m.inputPricePerMillionUsd > 0,
  )
  .sort((a, b) => a.inputPricePerMillionUsd! - b.inputPricePerMillionUsd!)[0];
const longest = [...catalog.rows].sort(
  (a, b) => b.contextLength - a.contextLength,
)[0];

function SourceNote() {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  return (
    <p className="discovery-source">
      {zh ? "公开目录快照" : "Public catalog snapshot"} ·{" "}
      {snapshot.fetchedAt.slice(0, 10)} ·{" "}
      <a href="https://openrouter.ai/models" target="_blank" rel="noreferrer">
        OpenRouter
      </a>
      <br />
      {zh
        ? "基准分数来自目录内的 Artificial Analysis 数据，不代表 WheelRouter 使用量。目录收录不等于当前账户可调用；以提供商配置与账户权限为准。"
        : "Benchmark scores are Artificial Analysis data from the catalog, not WheelRouter usage. Catalog inclusion does not guarantee access; availability depends on your account and provider configuration."}
    </p>
  );
}

export function CollectionsPage() {
  const { locale } = useI18n();
  const lang = locale.startsWith("zh") ? "zh" : "en";
  return (
    <main className="collection-page">
      <header>
        <h1>{lang === "zh" ? "模型合集" : "Model Collections"}</h1>
        <p>
          {lang === "zh"
            ? "探索按用途整理的 AI 模型合集，浏览免费模型、图像生成、编程模型等，为你的下一个项目找到合适的起点。"
            : "Explore collections of AI models in one catalog. Browse lists of free LLMs, image generation models, coding models, and more."}
        </p>
      </header>
      <div className="collection-grid">
        {modelCollections.map((collection) => (
          <a
            className="collection-card"
            key={collection.slug}
            href={`/collections/${collection.slug}?locale=${locale}`}
          >
            <h2>{collection.title[lang]}</h2>
            <p>{collection.description[lang]}</p>
            <span>
              {lang === "zh" ? "查看合集" : "View collection"}{" "}
              <ArrowRight size={17} />
            </span>
          </a>
        ))}
      </div>
      <SourceNote />
    </main>
  );
}

function ModelRows({ rows }: { rows: UnifiedModelCatalogRow[] }) {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  return (
    <div className="collection-models">
      {rows.map((model) => (
        <a
          href={modelDetailsHref(model.id, locale)}
          className="collection-model"
          key={model.id}
        >
          <ChatModelIcon model={{ id: model.id }} size={30} />
          <div>
            <h2>{model.name}</h2>
            <p>{model.description}</p>
            <small>
              {model.contextLength.toLocaleString(locale)}{" "}
              {zh ? "上下文 tokens" : "context tokens"} ·{" "}
              {model.inputModalities.join(", ")} →{" "}
              {model.outputModalities.join(", ")}
            </small>
          </div>
          <span className="collection-price">
            {formatUnifiedModelCatalogPrice(
              model,
              "input",
              zh ? "zh-CN" : "en",
            )}
            <small>{zh ? "输入价格" : "input price"}</small>
            <ArrowRight size={17} />
          </span>
        </a>
      ))}
    </div>
  );
}

export function CollectionDetailPage({ slug }: { slug: string }) {
  const { locale } = useI18n();
  const lang = locale.startsWith("zh") ? "zh" : "en";
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  const collection = modelCollections.find((item) => item.slug === slug);
  if (!collection)
    return (
      <main className="collection-page">
        <h1>{lang === "zh" ? "未找到合集" : "Collection not found"}</h1>
        <a href={`/collections?locale=${locale}`}>
          {lang === "zh" ? "返回所有合集" : "All collections"}
        </a>
      </main>
    );
  const rows = catalog.rows
    .filter(collection.matches)
    .filter((m) =>
      `${m.name} ${m.id}`.toLowerCase().includes(query.trim().toLowerCase()),
    );
  return (
    <main className="collection-page">
      <a className="discovery-back" href={`/collections?locale=${locale}`}>
        <ArrowLeft size={16} />
        {lang === "zh" ? "所有合集" : "All collections"}
      </a>
      <header>
        <h1>{collection.title[lang]}</h1>
        <p>{collection.description[lang]}</p>
      </header>
      <div className="collection-search">
        <Search size={18} />
        <input
          aria-label={
            lang === "zh" ? "搜索合集模型" : "Search collection models"
          }
          placeholder={lang === "zh" ? "搜索模型…" : "Search models…"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(24);
          }}
        />
        <span>
          {rows.length} {lang === "zh" ? "个模型" : "models"}
        </span>
      </div>
      {rows.length ? (
        <ModelRows rows={rows.slice(0, limit)} />
      ) : (
        <div className="discovery-empty">
          <p>
            {collection.unavailable?.[lang] ??
              (lang === "zh"
                ? "暂无匹配模型，请尝试其他关键词。"
                : "No matching models. Try another search.")}
          </p>
          <a href={`/models?locale=${locale}`}>
            {lang === "zh" ? "浏览所有模型" : "Browse all models"}{" "}
            <ArrowRight size={16} />
          </a>
        </div>
      )}
      {rows.length > limit && (
        <button
          className="discovery-button load-more"
          onClick={() => setLimit(limit + 24)}
        >
          {lang === "zh" ? "显示更多" : "Show more"}
        </button>
      )}
      <SourceNote />
    </main>
  );
}

function MetricCard({
  label,
  name,
  id,
  value,
  unit,
  help,
}: {
  label: string;
  name: string;
  id?: string;
  value: string;
  unit: string;
  help: string;
}) {
  const { locale } = useI18n();
  return (
    <a
      className="discovery-metric"
      href={id ? modelDetailsHref(id, locale) : `/models?locale=${locale}`}
    >
      <span className="discovery-muted">
        {label}{" "}
        <span title={help} aria-label={help}>
          <Info size={13} />
        </span>
      </span>
      <strong className="discovery-model-name">
        {id && <ChatModelIcon model={{ id }} size={21} />}
        {name}
      </strong>
      <div className="discovery-metric-value">
        <b>{value}</b> <span>{unit}</span>
      </div>
    </a>
  );
}

export function DiscoverPage() {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  const lang = zh ? "zh" : "en";
  const leaders = intelligence.slice(0, 5);
  const openLeader = openModels[0];
  const coder = coding[0];
  return (
    <main className="discover-page">
      <header className="discover-heading">
        <div>
          <h1>{zh ? "发现模型" : "Discover models"}</h1>
          <p>
            {zh
              ? "从模型能力、公开基准和目录价格出发，为你的应用选择合适的模型。"
              : "Practical starting points from model capabilities, public benchmarks, and catalog pricing."}
          </p>
        </div>
        <a className="discovery-button" href={`/models?locale=${locale}`}>
          {zh
            ? `浏览全部 ${catalog.totalCount} 个模型`
            : `Browse all ${catalog.totalCount} models`}
        </a>
      </header>
      <div className="discovery-overview">
        <section className="discovery-frontier">
          <p className="discovery-muted">{zh ? "前沿模型" : "The frontier"}</p>
          <h2>
            {zh
              ? "探索智能基准中的领先模型"
              : "Meet the leaders in model intelligence"}
          </h2>
          <p>
            {zh
              ? "按照目录快照中的 Artificial Analysis 智能指数排序。"
              : "Ranked by the Artificial Analysis intelligence index in our catalog snapshot."}
          </p>
          <div className="discovery-rank-head">
            <span>{zh ? "模型" : "Model"}</span>
            <span>{zh ? "智能指数 (0–100)" : "Intelligence (0–100)"}</span>
          </div>
          {leaders.map(({ model, score }, index) => (
            <a
              className="discovery-rank-row"
              href={modelDetailsHref(model.id, locale)}
              key={model.id}
            >
              <span>{index + 1}</span>
              <ChatModelIcon model={{ id: model.id }} size={32} />
              <div>
                <strong>{model.name.replace(/^[^:]+: /, "")}</strong>
                <small>{model.id.split("/")[0]}</small>
              </div>
              <span className="discovery-meter">
                <i style={{ width: `${Math.min(score, 100)}%` }} />
              </span>
              <b>{Math.round(score)}</b>
            </a>
          ))}
        </section>
        <div className="discovery-metrics">
          <MetricCard
            label={zh ? "模型目录" : "In the catalog"}
            name="WheelRouter"
            value={String(catalog.totalCount)}
            unit={zh ? "个模型" : "models"}
            help={
              zh
                ? "去重后的公开发现与本地目录数量；不是可调用模型数量。"
                : "Distinct public discovery and local catalog entries; not an account availability count."
            }
          />
          {openLeader && (
            <MetricCard
              label={zh ? "开放权重候选" : "Open-weight leader"}
              id={openLeader.model.id}
              name={openLeader.model.name.replace(/^[^:]+: /, "")}
              value={String(Math.round(openLeader.score))}
              unit={zh ? "智能指数" : "intelligence"}
              help={
                zh
                  ? "具有 Hugging Face 仓库链接的模型，按智能指数排序；许可需另行核查。"
                  : "Models with a Hugging Face repository, ranked by intelligence. Check individual licenses."
              }
            />
          )}
          {cheapest && (
            <MetricCard
              label={zh ? "最低非零输入标价" : "Lowest paid input price"}
              id={cheapest.id}
              name={cheapest.name.replace(/^[^:]+: /, "")}
              value={`$${cheapest.inputPricePerMillionUsd}`}
              unit={zh ? "/百万 tokens" : "/M tokens"}
              help={
                zh
                  ? "文本输出模型的目录输入 token 标价，不包含输出费用。"
                  : "Listed input token price for text-output models, excluding output charges."
              }
            />
          )}
          {longest && (
            <MetricCard
              label={zh ? "最长上下文" : "Largest context"}
              id={longest.id}
              name={longest.name.replace(/^[^:]+: /, "")}
              value={new Intl.NumberFormat(locale, {
                notation: "compact",
              }).format(longest.contextLength)}
              unit="tokens"
              help={
                zh
                  ? "目录声明的最大上下文，不代表每个提供商均支持。"
                  : "Maximum declared catalog context; provider limits may differ."
              }
            />
          )}
          {coder && (
            <MetricCard
              label={zh ? "编程领先模型" : "Coding leader"}
              id={coder.model.id}
              name={coder.model.name.replace(/^[^:]+: /, "")}
              value={String(Math.round(coder.score))}
              unit={zh ? "编程指数" : "coding index"}
              help="Artificial Analysis coding index"
            />
          )}
        </div>
      </div>
      <section className="discover-section">
        <h2>{zh ? "路由与模型工作流" : "Routing and model workflows"}</h2>
        <div className="discovery-router-grid">
          {[
            {
              name: "Ori",
              path: "/ori",
              text: zh
                ? "从需求出发，探索适合你的模型与开发入口。"
                : "Explore model selection and developer starting points for your use case.",
            },
            {
              name: "Fusion",
              path: "/fusion",
              text: zh
                ? "了解多模型组合及其接入方式。"
                : "Explore multi-model composition and integration patterns.",
            },
            {
              name: zh ? "提供商路由" : "Provider routing",
              path: "/docs#routing",
              text: zh
                ? "了解提供商顺序、回退与数据策略。"
                : "Learn about provider ordering, fallbacks, and data policies.",
            },
          ].map((item) => (
            <a
              className="collection-card"
              href={`${item.path.split("#")[0]}?locale=${locale}${item.path.includes("#") ? "#" + item.path.split("#")[1] : ""}`}
              key={item.path}
            >
              <h3>{item.name}</h3>
              <p>{item.text}</p>
              <ArrowRight size={17} />
            </a>
          ))}
        </div>
      </section>
      <DiscoverMediaSections />
      <section className="discover-section">
        <div className="discover-heading">
          <h2>{zh ? "探索每一种模态" : "Explore every modality"}</h2>
          <a href={`/collections?locale=${locale}`}>
            {zh ? "查看所有合集" : "View all collections"} →
          </a>
        </div>
        <div className="discovery-modality-grid">
          {modelCollections
            .filter((c) =>
              [
                "vision-models",
                "image-models",
                "video-models",
                "audio-models",
                "embedding-models",
                "text-to-speech-models",
                "speech-to-text-models",
                "rerank-models",
              ].includes(c.slug),
            )
            .map((c) => (
              <a href={`/collections/${c.slug}?locale=${locale}`} key={c.slug}>
                <strong>{c.title[lang]}</strong>
                <span>
                  {catalog.rows.filter(c.matches).length}{" "}
                  {zh ? "个模型" : "models"} <ArrowRight size={16} />
                </span>
              </a>
            ))}
        </div>
      </section>
      <SourceNote />
    </main>
  );
}
