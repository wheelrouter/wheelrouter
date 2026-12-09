import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  FileText,
  Globe2,
  Info,
  Lightbulb,
  List,
  Menu,
  Moon,
  Search,
  Sparkles,
  Sun,
  X,
  Bot,
  Layers,
  KeyRound,
  Route,
  Shield,
  Braces,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";
import { buildLocaleHref } from "#/lib/locale-href";
import {
  agentExample,
  apiExamples,
  docsCopy,
  documentationGroups,
  quickstartMarkdown,
  quickstartSections,
  sdkExamples,
  type DocsLanguage,
} from "./docs-copy";
import "./docs-reference.css";
import { documentMarkdown } from "./document-markdown";

function HighlightedCode({ code }: { code: string }) {
  const tokens = code.split(
    /("[^"\n]*"|'[^'\n]*'|`[^`]*`|\b(?:import|from|const|await|if|else|for|of|new|throw|return|print|as)\b|#[^\n]*|\/\/[^\n]*)/g,
  );
  return (
    <>
      {tokens.map((token, index) => (
        <span
          key={index}
          className={
            /^['"`]/.test(token)
              ? "dq-code-string"
              : /^(#|\/\/)/.test(token)
                ? "dq-code-comment"
                : /^(import|from|const|await|if|else|for|of|new|throw|return|print|as)$/.test(
                      token,
                    )
                  ? "dq-code-keyword"
                  : undefined
          }
        >
          {token}
        </span>
      ))}
    </>
  );
}

export function DocsCodeBlock({
  examples,
  label,
  locale,
}: {
  examples: Record<string, string>;
  label: string;
  locale: DocsLanguage;
}) {
  const names = Object.keys(examples);
  const [active, setActive] = useState(names[0]);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const id = useId();
  const c = docsCopy[locale];
  useEffect(() => {
    if (copied === "idle") return;
    const timer = setTimeout(() => setCopied("idle"), 2600);
    return () => clearTimeout(timer);
  }, [copied]);
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % names.length;
    else if (event.key === "ArrowLeft")
      next = (index + names.length - 1) % names.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = names.length - 1;
    else return;
    event.preventDefault();
    setActive(names[next]);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }
  return (
    <div className="dq-code" aria-label={label}>
      <div className="dq-code-toolbar">
        <div role="tablist" aria-label={label}>
          {names.map((name, i) => (
            <button
              data-slot="docs-control"
              type="button"
              key={name}
              role="tab"
              aria-selected={active === name}
              id={`${id}-tab-${i}`}
              aria-controls={`${id}-panel`}
              tabIndex={active === name ? 0 : -1}
              onKeyDown={(event) => onTabKey(event, i)}
              onClick={() => {
                setActive(name);
                setCopied("idle");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          data-slot="docs-control"
          type="button"
          className="dq-icon-button"
          aria-label={copied === "done" ? c.copied : c.copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(examples[active]);
              setCopied("done");
            } catch {
              setCopied("failed");
            }
          }}
        >
          {copied === "done" ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <pre
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${names.indexOf(active)}`}
        tabIndex={0}
      >
        <code>
          {examples[active].split("\n").map((line, i) => (
            <span className="dq-code-line" key={i}>
              <span className="dq-line-number" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <HighlightedCode code={line} />
                {"\n"}
              </span>
            </span>
          ))}
        </code>
      </pre>
      <span
        className={copied === "failed" ? "dq-copy-error" : "dq-sr-only"}
        role="status"
      >
        {copied === "done" ? c.copied : copied === "failed" ? c.copyFailed : ""}
      </span>
    </div>
  );
}

function DocsOverlay({
  title,
  closeLabel,
  onClose,
  children,
  drawer = false,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const target =
      ref.current?.querySelector<HTMLElement>("input") ??
      ref.current?.querySelector<HTMLElement>("button,a[href]");
    target?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, []);
  function trap(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const elements = Array.from(
      ref.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]),a[href],input,select,[tabindex="0"]',
      ) ?? [],
    );
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  return (
    <div
      className={`dq-overlay${drawer ? " dq-overlay-drawer" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="dq-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        ref={ref}
        onKeyDown={trap}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            data-slot="docs-control"
            className="dq-icon-button"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export type DocsDocument = {
  section: "docs" | "api" | "client" | "agent" | "cookbook";
  eyebrow: string;
  title: string;
  subtitle: string;
  groups: {
    label: string;
    items: {
      label: string;
      href: string;
      description?: string;
      active?: boolean;
    }[];
  }[];
  toc: { id: string; label: string }[];
  markdown: string;
};

export function DocsQuickstart({
  document: pageDocument,
  children,
}: { document?: DocsDocument; children?: ReactNode } = {}) {
  const { locale: currentLocale, setLocale, t } = useI18n();
  const locale: DocsLanguage = currentLocale === "zh-CN" ? "zh-CN" : "en";
  const c = docsCopy[locale];
  const [overlay, setOverlay] = useState<
    "search" | "assistant" | "navigation" | null
  >(null);
  const articleBody = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [tocOpen, setTocOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "done" | "failed">(
    "idle",
  );
  const groups = useMemo(
    () =>
      pageDocument?.groups ??
      documentationGroups(locale).map((items, index) => ({
        label: c.group[index],
        items: items.map((item) => ({
          ...item,
          active: item.href === "#overview",
        })),
      })),
    [locale, pageDocument, c.group],
  );
  const sections = useMemo(
    () =>
      pageDocument?.toc ??
      quickstartSections.map(([id, en, cn]) => ({
        id,
        label: locale === "zh-CN" ? cn : en,
      })),
    [locale, pageDocument],
  );
  const markdown = pageDocument?.markdown ?? quickstartMarkdown(locale);
  const topics = useMemo(
    () => [
      ...sections.map(({ id, label }) => ({
        label,
        href: `#${id}`,
        description: "",
      })),
      ...groups.flatMap((group) => group.items),
    ],
    [sections, groups],
  );
  const results = useMemo(
    () =>
      topics.filter((topic) =>
        `${topic.label} ${topic.description}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    [query, topics],
  );
  const href = (value: string) => {
    if (value.startsWith("#")) return value;
    const url = new URL(value, "https://gateway.invalid");
    return buildLocaleHref(
      { pathname: url.pathname, searchStr: url.search, hash: url.hash },
      locale,
    );
  };
  useEffect(() => {
    try {
      setDark(localStorage.getItem("ai-gateway-docs-theme") === "dark");
    } catch {
      /* Storage can be disabled. */
    }
  }, []);
  useEffect(() => {
    function hotkey(event: globalThis.KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "k" || event.key.toLowerCase() === "i") {
        event.preventDefault();
        setQuery("");
        setOverlay(event.key.toLowerCase() === "k" ? "search" : "assistant");
      }
    }
    document.addEventListener("keydown", hotkey);
    return () => document.removeEventListener("keydown", hotkey);
  }, []);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((entry) => entry.isIntersecting);
        if (current) setActiveSection(current.target.id);
      },
      { rootMargin: "-120px 0px -65% 0px" },
    );
    ["overview", ...sections.map(({ id }) => id)].forEach((id) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [sections]);
  useEffect(() => {
    if (copyStatus === "idle") return;
    const timer = setTimeout(() => setCopyStatus("idle"), 2600);
    return () => clearTimeout(timer);
  }, [copyStatus]);
  function openSearch(mode: "search" | "assistant") {
    setQuery("");
    setOverlay(mode);
  }
  function currentMarkdown() {
    return pageDocument && articleBody.current
      ? documentMarkdown(
          articleBody.current,
          pageDocument.title,
          pageDocument.subtitle,
        )
      : markdown;
  }
  async function copyPage() {
    try {
      await navigator.clipboard.writeText(currentMarkdown());
      setCopyStatus("done");
    } catch {
      setCopyStatus("failed");
    }
  }
  function viewPage() {
    const url = URL.createObjectURL(
      new Blob([currentMarkdown()], { type: "text/plain;charset=utf-8" }),
    );
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function downloadPage() {
    const url = URL.createObjectURL(
      new Blob([currentMarkdown()], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `ai-gateway-${pageDocument?.section ?? "quickstart"}-${locale}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function goSection(id: string) {
    setActiveSection(id);
    setTocOpen(false);
    setOverlay(null);
  }
  function topicIcon(href: string) {
    const Icon = href.includes("key")
      ? KeyRound
      : href.includes("routing") || href.includes("router")
        ? Route
        : href.includes("tool") || href.includes("plugins")
          ? Braces
          : href.includes("zdr") || href.includes("guardrail")
            ? Shield
            : href === "#overview"
              ? BookOpen
              : href.includes("models")
                ? Layers
                : FileText;
    return <Icon size={14} />;
  }
  function navigation() {
    return (
      <nav aria-label={c.menu}>
        {groups.map(({ items, label }) => (
          <details key={label} open className="dq-nav-group">
            <summary>
              {label}
              <ChevronDown size={13} />
            </summary>
            <div>
              {items.map((topic) => (
                <a
                  key={topic.label}
                  href={href(topic.href)}
                  className={topic.active ? "dq-nav-active" : ""}
                  aria-current={topic.active ? "page" : undefined}
                  onClick={() => setOverlay(null)}
                >
                  {topicIcon(topic.href)}
                  <span>{topic.label}</span>
                </a>
              ))}
            </div>
          </details>
        ))}
        <a href={href("/status")}>{t("common.status")}</a>
      </nav>
    );
  }
  function toc() {
    return (
      <nav aria-label={c.onPage}>
        {sections.map(({ id, label }) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={
              activeSection === id ||
              (activeSection === "overview" && id === sections[0]?.id)
                ? "location"
                : undefined
            }
            onClick={() => goSection(id)}
          >
            {label}
          </a>
        ))}
      </nav>
    );
  }
  function sectionTitle(id: string, title: string) {
    return (
      <h2>
        <a href={`#${id}`} onClick={() => goSection(id)}>
          {title}
        </a>
      </h2>
    );
  }
  const title = (index: number) =>
    quickstartSections[index][locale === "zh-CN" ? 2 : 1];
  return (
    <div
      className={`docs-quickstart-reference${pageDocument ? " dq-document-page" : ""}`}
      data-theme={dark ? "dark" : "light"}
    >
      <a className="dq-skip" href="#overview">
        {c.quickstart}
      </a>
      <header className="dq-header">
        <div className="dq-header-main">
          <a className="dq-brand" href={href("/")}>
            <Sparkles size={25} />
            <span>WheelRouter</span>
          </a>
          <div className="dq-header-search">
            <button
              type="button"
              data-slot="docs-control"
              onClick={() => openSearch("search")}
            >
              <Search size={16} />
              <span>{c.search}</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              type="button"
              data-slot="docs-control"
              className="dq-ask"
              onClick={() => openSearch("assistant")}
            >
              <Sparkles size={15} />
              {c.ask}
            </button>
          </div>
          <nav
            className="dq-product-nav"
            aria-label={locale === "zh-CN" ? "产品导航" : "Product navigation"}
          >
            {[
              ["/models", "Models", "模型"],
              ["/benchmarks", "Benchmarks", "基准测试"],
              ["/chat", "Chat", "聊天"],
              ["/rankings", "Rankings", "排行榜"],
              ["/apps", "Apps", "应用"],
              ["/ori", "Ori", "Ori"],
            ].map(([url, en, cn]) => (
              <a key={url} href={href(url)}>
                {locale === "zh-CN" ? cn : en}
              </a>
            ))}
          </nav>
          <div className="dq-header-actions">
            <a className="dq-sign-in" href={href("/login")}>
              {locale === "zh-CN" ? "登录" : "Sign In"}
            </a>
            <label className="dq-language">
              <Globe2 size={16} />
              <select
                aria-label={locale === "zh-CN" ? "语言" : "Language"}
                value={locale}
                onChange={(event) =>
                  setLocale(event.target.value === "zh-CN" ? "zh-CN" : "en")
                }
              >
                <option value="en">EN</option>
                <option value="zh-CN">中文</option>
              </select>
            </label>
            <button
              type="button"
              data-slot="docs-control"
              className="dq-icon-button"
              aria-label={c.theme}
              onClick={() =>
                setDark((value) => {
                  const next = !value;
                  try {
                    localStorage.setItem(
                      "ai-gateway-docs-theme",
                      next ? "dark" : "light",
                    );
                  } catch {
                    /* Storage can be disabled. */
                  }
                  return next;
                })
              }
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
        <div className="dq-header-tabs">
          <nav
            aria-label={
              locale === "zh-CN" ? "文档分区" : "Documentation sections"
            }
          >
            {[
              "/docs",
              "/docs/api_reference/overview",
              "/docs/client-sdks/overview",
              "/docs/agent-sdk/overview",
              "/docs/cookbook/get-started/quickstart",
            ].map((url, i) => (
              <a
                key={url}
                href={href(url)}
                aria-current={
                  ["docs", "api", "client", "agent", "cookbook"][i] ===
                  (pageDocument?.section ?? "docs")
                    ? "page"
                    : undefined
                }
              >
                {(() => {
                  const Icon = [BookOpen, Code2, Layers, Bot, FileText][i];
                  return <Icon size={15} />;
                })()}
                {c.nav[i]}
              </a>
            ))}
          </nav>
          <button
            type="button"
            data-slot="docs-control"
            className="dq-mobile-search dq-icon-button"
            aria-label={c.searchTitle}
            onClick={() => openSearch("search")}
          >
            <Search size={18} />
          </button>
        </div>
      </header>
      <div className="dq-mobile-bar">
        <button
          type="button"
          data-slot="docs-control"
          onClick={() => setOverlay("navigation")}
        >
          <Menu size={18} />
          {c.menu}
        </button>
        <button
          type="button"
          data-slot="docs-control"
          aria-expanded={tocOpen}
          aria-controls="dq-mobile-toc"
          onClick={() => setTocOpen((value) => !value)}
        >
          <List size={17} />
          {c.onPage}
          <ChevronDown size={13} />
        </button>
      </div>
      {tocOpen && (
        <div className="dq-mobile-toc" id="dq-mobile-toc">
          {toc()}
        </div>
      )}
      <div className="dq-layout">
        <aside className="dq-sidebar">{navigation()}</aside>
        <main className="dq-article">
          <section id="overview" className="dq-overview">
            <div className="dq-eyebrow">
              {pageDocument?.eyebrow ?? c.overview}
            </div>
            <div className="dq-title-line">
              <h1>{pageDocument?.title ?? c.quickstart}</h1>
              <div className="dq-copy-page">
                <button
                  type="button"
                  data-slot="docs-control"
                  onClick={copyPage}
                >
                  {copyStatus === "done" ? (
                    <Check size={14} />
                  ) : (
                    <Copy size={14} />
                  )}
                  {copyStatus === "done" ? c.copied : c.copyPage}
                </button>
                <details>
                  <summary aria-label={c.options}>
                    <ChevronDown size={14} />
                  </summary>
                  <div>
                    <button
                      type="button"
                      data-slot="docs-control"
                      onClick={copyPage}
                    >
                      <Copy size={14} />
                      {c.markdown}
                    </button>
                    <button
                      type="button"
                      data-slot="docs-control"
                      onClick={viewPage}
                    >
                      <FileText size={14} />
                      {locale === "zh-CN"
                        ? "查看 Markdown"
                        : "View as Markdown"}
                    </button>
                    <button
                      type="button"
                      data-slot="docs-control"
                      onClick={downloadPage}
                    >
                      <Download size={14} />
                      {c.download}
                    </button>
                  </div>
                </details>
              </div>
            </div>
            <p className="dq-subtitle">
              {pageDocument?.subtitle ?? c.subtitle}
            </p>
            <span
              role="status"
              className={
                copyStatus === "failed" ? "dq-copy-error" : "dq-sr-only"
              }
            >
              {copyStatus === "failed" ? c.copyFailed : ""}
            </span>
            {!pageDocument && (
              <>
                <p>{c.intro}</p>
                <p>{c.methods}</p>
                <table className="dq-integration-table">
                  <thead>
                    <tr>
                      {c.tableHeaders.map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {["API", c.nav[2], c.nav[3]].map((label, i) => (
                      <tr key={label}>
                        <td>
                          <a href={`#${quickstartSections[i][0]}`}>{label}</a>
                        </td>
                        <td>{c.integration[i]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="dq-callout dq-info">
                  <Info size={18} />
                  <p>
                    {c.assistantTip}
                    <a href={href("/llms.txt")}>{c.assistantLink}</a>
                    {c.assistantEnd}
                  </p>
                </div>
                <div className="dq-callout dq-tip">
                  <Lightbulb size={18} />
                  <p>
                    {c.freeTip}
                    <a
                      href={href(
                        "/models?max_input_price=0&max_output_price=0",
                      )}
                    >
                      {c.freeLink}
                    </a>
                    {c.freeEnd}
                    <a href={href("/pricing#faq")}>{c.faq}</a>.
                  </p>
                </div>
              </>
            )}
          </section>
          {pageDocument ? (
            <div ref={articleBody}>{children}</div>
          ) : (
            <>
              <section id="api">
                {sectionTitle("api", title(0))}
                <p>{c.apiIntro}</p>
                <p>
                  <a href={href("/dashboard#api-keys")}>
                    {c.key}
                    <ArrowUpRight size={13} />
                  </a>
                  <span className="dq-link-divider">·</span>
                  <a href={href("/models")}>
                    {c.model}
                    <ArrowUpRight size={13} />
                  </a>
                </p>
                <DocsCodeBlock
                  examples={apiExamples}
                  label={title(0)}
                  locale={locale}
                />
                <p className="dq-note">{c.apiNote}</p>
              </section>
              <section id="client-sdks">
                {sectionTitle("client-sdks", title(1))}
                <p>{c.clientIntro}</p>
                <DocsCodeBlock
                  examples={sdkExamples}
                  label={title(1)}
                  locale={locale}
                />
                <p>
                  <a href={href("/sdk")}>
                    {c.sdkLink}
                    <ArrowRight size={15} />
                  </a>
                </p>
              </section>
              <section id="agent-sdk">
                {sectionTitle("agent-sdk", title(2))}
                <p>{c.agentIntro}</p>
                <div className="dq-callout dq-info">
                  <Info size={18} />
                  <p>{c.agentNote}</p>
                </div>
                <DocsCodeBlock
                  examples={{ TypeScript: agentExample }}
                  label={title(2)}
                  locale={locale}
                />
                <p>
                  <a href={href("/docs?guide=advanced#tool-calling")}>
                    {c.agentMore}
                    <ArrowRight size={15} />
                  </a>
                </p>
              </section>
              <section id="openai-sdk">
                {sectionTitle("openai-sdk", title(3))}
                <p>{c.openaiIntro}</p>
                <DocsCodeBlock
                  examples={{
                    Python: sdkExamples.Python.split("\n\nresponse =")[0],
                    TypeScript: sdkExamples.TypeScript.split(
                      "\n\nconst response =",
                    )[0],
                  }}
                  label={title(3)}
                  locale={locale}
                />
              </section>
              <section id="third-party-sdks">
                {sectionTitle("third-party-sdks", title(4))}
                <p>{c.thirdIntro}</p>
                <table className="dq-integration-table">
                  <tbody>
                    {[
                      "http://localhost:3000/v1",
                      "AI_GATEWAY_API_KEY",
                      "openai/gpt-4.1-mini",
                    ].map((value, i) => (
                      <tr key={value}>
                        <td>{c.thirdLabels[i]}</td>
                        <td>
                          <code>{value}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>{c.thirdNote}</p>
                <a href={href("/examples")}>
                  {c.integrations}
                  <ArrowRight size={15} />
                </a>
              </section>
              <section id="ai-assistant">
                {sectionTitle("ai-assistant", title(5))}
                <p>{c.aiIntro}</p>
                <div className="dq-doc-links">
                  <a href={href("/llms.txt")}>
                    <FileText size={19} />
                    <span>llms.txt</span>
                    <ArrowUpRight size={16} />
                  </a>
                  <a href={href("/llms-full.txt")}>
                    <BookOpen size={19} />
                    <span>llms-full.txt</span>
                    <ArrowUpRight size={16} />
                  </a>
                </div>
                <p>{c.aiNote}</p>
              </section>
              <footer className="dq-article-footer">
                <a href={href("/api-reference")}>
                  <Code2 size={16} />
                  {c.edit}
                </a>
                <a
                  className="dq-next"
                  href={href("/docs?guide=advanced#advanced-guides")}
                >
                  <span>
                    {c.next}
                    <strong>{c.advanced}</strong>
                  </span>
                  <ArrowRight size={20} />
                </a>
                <div>{c.footer}</div>
              </footer>
            </>
          )}
          <div className="dq-question-bar">
            <button
              type="button"
              data-slot="docs-control"
              onClick={() => openSearch("assistant")}
            >
              <span>
                {locale === "zh-CN" ? "提出问题…" : "Ask a question…"}
              </span>
              <span className="dq-question-send">
                <ArrowRight size={17} />
              </span>
            </button>
          </div>
        </main>
        <aside className="dq-toc">
          <h2>
            <List size={15} />
            {c.onPage}
          </h2>
          {toc()}
        </aside>
      </div>
      {overlay && (
        <DocsOverlay
          title={
            overlay === "navigation"
              ? c.menu
              : overlay === "assistant"
                ? c.assistantTitle
                : c.searchTitle
          }
          closeLabel={c.close}
          onClose={() => setOverlay(null)}
          drawer={overlay === "navigation"}
        >
          {overlay === "navigation" ? (
            navigation()
          ) : (
            <>
              <div className="dq-search-field">
                <Search size={19} />
                <input
                  aria-label={c.searchTitle}
                  placeholder={c.search}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              {overlay === "assistant" && (
                <div className="dq-assistant-notice">
                  <Sparkles size={20} />
                  <p>{c.assistantUnavailable}</p>
                  <a href={href("/chat")}>
                    {c.chat}
                    <ArrowUpRight size={15} />
                  </a>
                </div>
              )}
              <div className="dq-search-results">
                {results.length ? (
                  results.map((topic, i) => (
                    <a
                      key={`${topic.href}-${i}`}
                      href={href(topic.href)}
                      onClick={() => {
                        setOverlay(null);
                        if (topic.href.startsWith("#"))
                          setActiveSection(topic.href.slice(1));
                      }}
                    >
                      <FileText size={17} />
                      <span>{topic.label}</span>
                      <ChevronRight size={15} />
                    </a>
                  ))
                ) : (
                  <p>{c.noResults}</p>
                )}
              </div>
              <p className="dq-search-help">{c.searchHelp}</p>
            </>
          )}
        </DocsOverlay>
      )}
    </div>
  );
}
