import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  FileText,
  GraduationCap,
  KeyRound,
  List,
  MapPin,
  Scale,
  Search,
  Shield,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";
import {
  replaceProviderDirectorySearch,
  type ProviderCapabilityFilter,
  type ProviderDirectoryDirection,
  type ProviderDirectorySearch,
  type ProviderDirectorySort,
  type ProviderDirectorySource,
  type ProviderDirectoryView,
} from "#/lib/public-route-search";
import { providerDirectoryCopy } from "./provider-directory-copy";
import {
  compactProviderTokens,
  emptyProviderFilters,
  localProviderEntries,
  matchesProviderCapability,
  matchesProviderFilters,
  providerRetention,
  publicProviderSnapshot,
  sortProviderEntries,
  type ProviderEntry,
  type ProviderFilters,
  type ProviderLocalStatus,
  type ProviderSortKey,
} from "./provider-directory-data";

type ProviderDirectoryProps = {
  status: ProviderLocalStatus[];
  initialQuery?: string;
  initialCapability?: ProviderCapabilityFilter;
  initialSource?: ProviderDirectorySource;
  initialView?: ProviderDirectoryView;
  initialSort?: ProviderDirectorySort;
  initialDirection?: ProviderDirectoryDirection;
  resources: ReactNode;
};

const directorySortKeys: Record<ProviderDirectorySort, ProviderSortKey> = {
  name: "name",
  tokens: "dailyTokens",
  monthly: "monthlyTokens",
  models: "modelCount",
};

export function ProviderDirectory({
  status,
  initialQuery = "",
  initialCapability,
  initialSource = "openrouter",
  initialView = "table",
  initialSort = "tokens",
  initialDirection = "desc",
  resources,
}: ProviderDirectoryProps) {
  const { locale } = useI18n();
  const text = providerDirectoryCopy[locale.startsWith("zh") ? "zh" : "en"];
  const [source, setSource] = useState<ProviderDirectorySource>(initialSource);
  const [view, setView] = useState<ProviderDirectoryView>(initialView);
  const [query, setQuery] = useState(initialQuery);
  const [capability, setCapability] = useState<
    ProviderCapabilityFilter | undefined
  >(initialCapability === "all" ? undefined : initialCapability);
  const [filters, setFilters] = useState<ProviderFilters>(() => ({
    ...emptyProviderFilters(),
    training: initialCapability === "noTraining" ? ["no-training"] : [],
    retention: initialCapability === "zdr" ? ["zero"] : [],
    access: initialCapability === "byok" ? ["byok"] : [],
  }));
  const [sort, setSort] = useState<ProviderDirectorySort>(initialSort);
  const [direction, setDirection] =
    useState<ProviderDirectoryDirection>(initialDirection);
  const [filterPanel, setFilterPanel] = useState(false);
  const filterToggleRef = useRef<HTMLButtonElement>(null);
  const filterCloseRef = useRef<HTMLButtonElement>(null);
  const filterPanelRef = useRef<HTMLElement>(null);
  const providers: ProviderEntry[] = useMemo(
    () =>
      source === "openrouter"
        ? publicProviderSnapshot.providers
        : localProviderEntries(status),
    [source, status],
  );
  const visible = useMemo(
    () =>
      sortProviderEntries(
        providers.filter(
          (provider) =>
            matchesProviderFilters(provider, query, filters) &&
            matchesProviderCapability(provider, capability),
        ),
        directorySortKeys[sort],
        direction,
      ),
    [providers, query, filters, capability, sort, direction],
  );
  const countries = useMemo(
    () =>
      [
        ...new Set(
          providers
            .map((provider) => provider.headquarters)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [providers],
  );
  const standaloneCapability =
    capability === "streaming" || capability === "structured"
      ? capability
      : undefined;
  const hasFilters =
    query.length > 0 ||
    Boolean(capability) ||
    Object.values(filters).some((values) => values.length);
  const activeFilterCount = Object.values(filters).reduce(
    (total, values) => total + values.length,
    standaloneCapability ? 1 : 0,
  );
  const names = new Intl.DisplayNames(
    [locale.startsWith("zh") ? "zh-CN" : "en"],
    { type: "region" },
  );
  const yesNo = (value: boolean | null) =>
    value === null ? "—" : value ? text.yes : text.no;
  const country = (code: string | null) =>
    code ? (names.of(code) ?? code) : "—";
  const retention = (provider: ProviderEntry) => {
    const value = providerRetention(provider);
    return value === "limited"
      ? `${provider.retentionDays} ${text.days}`
      : value === "unknown"
        ? "—"
        : text[value];
  };
  const profile = (provider: ProviderEntry) =>
    source === "openrouter"
      ? `https://openrouter.ai/provider/${encodeURIComponent(provider.id)}`
      : `/providers/${encodeURIComponent(provider.id)}`;
  function syncSearch(overrides: Partial<ProviderDirectorySearch> = {}) {
    replaceProviderDirectorySearch({
      capability,
      direction,
      q: query,
      source,
      sort,
      view,
      ...overrides,
    });
  }
  useEffect(() => {
    if (!filterPanel) return;
    filterCloseRef.current?.focus();
    function handleFilterKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setFilterPanel(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        filterPanelRef.current?.querySelectorAll<HTMLElement>(
          'summary, input:not(:disabled), button:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.closest("details:not([open])"));
      const first = filterCloseRef.current ?? focusable[0],
        last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", handleFilterKeys);
    return () => {
      document.removeEventListener("keydown", handleFilterKeys);
      filterToggleRef.current?.focus();
    };
  }, [filterPanel]);
  function icon(provider: ProviderEntry) {
    return (
      <span className="provider-directory-icon" aria-hidden="true">
        <span>{provider.name.slice(0, 1)}</span>
        {provider.iconUrl ? (
          <img
            src={provider.iconUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        ) : null}
      </span>
    );
  }
  function providerLink(provider: ProviderEntry) {
    return (
      <a
        className="provider-directory-name"
        href={profile(provider)}
        {...(source === "openrouter"
          ? {
              target: "_blank",
              rel: "noreferrer",
              title: `${provider.name} · OpenRouter`,
            }
          : {})}
      >
        {icon(provider)}
        <span>{provider.name}</span>
      </a>
    );
  }
  function policyLink(url: string | null, label: string) {
    return url ? (
      <a
        className="provider-policy-link"
        href={url}
        target="_blank"
        rel="noreferrer"
      >
        {label}
        <ArrowUpRight size={12} aria-hidden="true" />
      </a>
    ) : (
      <span title={text.unknown}>—</span>
    );
  }
  function toggle(group: keyof ProviderFilters, value: string) {
    const enabled = !filters[group].includes(value);
    setFilters((current) => ({
      ...current,
      [group]: enabled
        ? [...current[group], value]
        : current[group].filter((item) => item !== value),
    }));
    const nextCapability =
      group === "training" && value === "no-training"
        ? enabled
          ? "noTraining"
          : capability === "noTraining"
            ? undefined
            : capability
        : group === "retention" && value === "zero"
          ? enabled
            ? "zdr"
            : capability === "zdr"
              ? undefined
              : capability
          : group === "access" && value === "byok"
            ? enabled
              ? "byok"
              : capability === "byok"
                ? undefined
                : capability
            : capability;
    if (nextCapability !== capability) {
      setCapability(nextCapability);
      syncSearch({ capability: nextCapability });
    }
  }
  function clear() {
    setQuery("");
    setCapability(undefined);
    setFilters(emptyProviderFilters());
    syncSearch({ capability: undefined, q: "" });
  }
  function changeSource(next: ProviderDirectorySource) {
    setSource(next);
    syncSearch({ source: next });
  }
  function changeView(next: ProviderDirectoryView) {
    setView(next);
    syncSearch({ view: next });
  }
  function updateQuery(next: string) {
    setQuery(next);
    syncSearch({ q: next });
  }
  function sortBy(key: ProviderDirectorySort) {
    const nextDirection =
      sort === key
        ? direction === "asc"
          ? "desc"
          : "asc"
        : key === "name"
          ? "asc"
          : "desc";
    setSort(key);
    setDirection(nextDirection);
    syncSearch({ direction: nextDirection, sort: key });
  }
  function sortable(key: ProviderDirectorySort, label: string) {
    return (
      <th
        scope="col"
        aria-sort={
          sort === key
            ? direction === "asc"
              ? "ascending"
              : "descending"
            : "none"
        }
      >
        <button
          data-slot="provider-directory-button"
          onClick={() => sortBy(key)}
          type="button"
        >
          {label}
          {sort === key ? (
            direction === "asc" ? (
              <ArrowUp size={14} />
            ) : (
              <ArrowDown size={14} />
            )
          ) : (
            <ArrowUpDown size={14} />
          )}
        </button>
      </th>
    );
  }
  function option(
    group: keyof ProviderFilters,
    value: string,
    label: string,
    predicate: (provider: ProviderEntry) => boolean,
  ) {
    return (
      <label className="provider-filter-option" key={value}>
        <input
          type="checkbox"
          checked={filters[group].includes(value)}
          onChange={() => toggle(group, value)}
        />
        <span>{label}</span>
        <span className="provider-filter-count">
          {providers.filter(predicate).length}
        </span>
      </label>
    );
  }
  return (
    <main className="provider-directory">
      {filterPanel ? (
        <button
          aria-hidden="true"
          className="provider-filter-backdrop"
          data-provider-filter-backdrop="true"
          onClick={() => setFilterPanel(false)}
          tabIndex={-1}
          type="button"
        />
      ) : null}
      <aside
        className={`provider-directory-sidebar${filterPanel ? " is-open" : ""}`}
        aria-label={text.filters}
        id="provider-directory-filters"
        ref={filterPanelRef}
      >
        <div className="provider-filter-mobile-head">
          <strong>{text.filters}</strong>
          <button
            data-slot="provider-directory-button"
            aria-label={text.closeFilters}
            onClick={() => setFilterPanel(false)}
            ref={filterCloseRef}
            type="button"
          >
            <X size={18} />
          </button>
        </div>
        <details open>
          <summary>
            <GraduationCap size={16} />
            {text.training}
            <ChevronDown size={15} />
          </summary>
          <div>
            {option(
              "training",
              "trains",
              text.trains,
              (provider) => provider.trains === true,
            )}
            {option(
              "training",
              "no-training",
              text.noTraining,
              (provider) => provider.trains === false,
            )}
          </div>
        </details>
        <details open>
          <summary>
            <Shield size={16} />
            {text.retention}
            <ChevronDown size={15} />
          </summary>
          <div>
            {option(
              "retention",
              "zero",
              text.zero,
              (provider) => providerRetention(provider) === "zero",
            )}
            {option(
              "retention",
              "limited",
              text.limited,
              (provider) => providerRetention(provider) === "limited",
            )}
            {option(
              "retention",
              "retains",
              text.retains,
              (provider) => providerRetention(provider) === "retains",
            )}
          </div>
        </details>
        <details open>
          <summary>
            <FileText size={16} />
            {text.policies}
            <ChevronDown size={15} />
          </summary>
          <div>
            {option("policies", "terms", text.hasTerms, (provider) =>
              Boolean(provider.termsUrl),
            )}
            {option("policies", "privacy", text.hasPrivacy, (provider) =>
              Boolean(provider.privacyUrl),
            )}
          </div>
        </details>
        <details open>
          <summary>
            <KeyRound size={16} />
            {text.access}
            <ChevronDown size={15} />
          </summary>
          <div>
            {option(
              "access",
              "byok",
              text.byok,
              (provider) => provider.byok === true,
            )}
            {option(
              "access",
              "moderation",
              text.moderation,
              (provider) => provider.moderation === true,
            )}
          </div>
        </details>
        <details>
          <summary>
            <MapPin size={16} />
            {text.headquarters}
            <ChevronDown size={15} />
          </summary>
          <div>
            {countries.map((code) =>
              option(
                "headquarters",
                code,
                country(code),
                (provider) => provider.headquarters === code,
              ),
            )}
          </div>
        </details>
        {hasFilters ? (
          <button
            data-slot="provider-directory-button"
            className="provider-reset"
            onClick={clear}
            type="button"
          >
            {text.clear}
          </button>
        ) : null}
      </aside>
      <div className="provider-directory-main">
        <header className="provider-directory-heading">
          <h1>{text.title}</h1>
          <div>
            <label className="provider-directory-source">
              <select
                aria-label={text.source}
                value={source}
                onChange={(event) =>
                  changeSource(event.target.value as typeof source)
                }
              >
                <option value="openrouter">{text.publicSource}</option>
                <option value="gateway">{text.localSource}</option>
              </select>
              {source === "openrouter" ? (
                <span>
                  {text.snapshot} ·{" "}
                  {publicProviderSnapshot.fetchedAtUtc.slice(0, 10)}
                </span>
              ) : null}
            </label>
            <a
              className="provider-compare-trigger"
              href={`/providers/compare?source=${source}`}
            >
              <Scale size={17} />
              {text.compare}
            </a>
          </div>
        </header>
        <div className="provider-directory-toolbar">
          <button
            data-slot="provider-directory-button"
            className="provider-mobile-filter"
            aria-controls="provider-directory-filters"
            aria-expanded={filterPanel}
            onClick={() => setFilterPanel(!filterPanel)}
            ref={filterToggleRef}
            type="button"
          >
            <SlidersHorizontal size={16} />
            {text.filters}
            {activeFilterCount > 0 ? (
              <span
                aria-label={`${text.filters}: ${activeFilterCount}`}
                aria-live="polite"
                className="provider-mobile-filter-count"
              >
                {activeFilterCount}
              </span>
            ) : null}
          </button>
          <label className="provider-search">
            <Search size={17} />
            <input
              type="search"
              autoComplete="off"
              name="providers-directory-search"
              placeholder={text.search}
              aria-label={text.search}
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
            />
          </label>
          <span className="provider-result-count" aria-live="polite">
            {visible.length} {text.of} {providers.length}
          </span>
          <div
            className="provider-view-toggle"
            aria-label={locale.startsWith("zh") ? "显示方式" : "Display mode"}
            role="group"
          >
            <button
              data-slot="provider-directory-button"
              aria-pressed={view === "list"}
              onClick={() => changeView("list")}
              type="button"
            >
              <List size={16} />
              {text.list}
            </button>
            <button
              data-slot="provider-directory-button"
              aria-pressed={view === "table"}
              onClick={() => changeView("table")}
              type="button"
            >
              <Table2 size={16} />
              {text.table}
            </button>
          </div>
        </div>
        {standaloneCapability ? (
          <p aria-live="polite" role="status">
            {locale.startsWith("zh") ? "已筛选能力" : "Capability filter"}:{" "}
            {standaloneCapability === "streaming"
              ? "Streaming"
              : locale.startsWith("zh")
                ? "结构化输出"
                : "Structured outputs"}
          </p>
        ) : null}
        {visible.length ? (
          view === "table" ? (
            <div
              className="provider-table-scroll"
              tabIndex={0}
              aria-label={text.title}
            >
              <table className="provider-directory-table">
                <thead>
                  <tr>
                    {sortable("name", text.provider)}
                    <th scope="col">{text.trainsColumn}</th>
                    <th scope="col">{text.retention}</th>
                    <th scope="col">{text.byokColumn}</th>
                    <th scope="col">{text.headquarters}</th>
                    <th scope="col">{text.termsColumn}</th>
                    <th scope="col">{text.privacyColumn}</th>
                    {sortable("tokens", text.daily)}
                    {sortable("monthly", text.monthly)}
                    {sortable("models", text.models)}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((provider) => (
                    <tr key={provider.id}>
                      <td>{providerLink(provider)}</td>
                      <td>{yesNo(provider.trains)}</td>
                      <td>{retention(provider)}</td>
                      <td>{yesNo(provider.byok)}</td>
                      <td>{country(provider.headquarters)}</td>
                      <td>{policyLink(provider.termsUrl, text.terms)}</td>
                      <td>{policyLink(provider.privacyUrl, text.privacy)}</td>
                      <td>{compactProviderTokens(provider.dailyTokens)}</td>
                      <td>{compactProviderTokens(provider.monthlyTokens)}</td>
                      <td>{provider.modelCount ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="provider-directory-list">
              {visible.map((provider) => (
                <article key={provider.id}>
                  <header>
                    {providerLink(provider)}
                    <span>
                      {provider.modelCount ?? "—"} {text.models}
                    </span>
                  </header>
                  <dl>
                    <div>
                      <dt>{text.trainsColumn}</dt>
                      <dd>{yesNo(provider.trains)}</dd>
                    </div>
                    <div>
                      <dt>{text.retention}</dt>
                      <dd>{retention(provider)}</dd>
                    </div>
                    <div>
                      <dt>{text.byokColumn}</dt>
                      <dd>{yesNo(provider.byok)}</dd>
                    </div>
                    <div>
                      <dt>{text.headquarters}</dt>
                      <dd>{country(provider.headquarters)}</dd>
                    </div>
                    <div>
                      <dt>{text.daily}</dt>
                      <dd>{compactProviderTokens(provider.dailyTokens)}</dd>
                    </div>
                    <div>
                      <dt>{text.monthly}</dt>
                      <dd>{compactProviderTokens(provider.monthlyTokens)}</dd>
                    </div>
                  </dl>
                  <footer>
                    {policyLink(provider.termsUrl, text.terms)}
                    {policyLink(provider.privacyUrl, text.privacy)}
                    <a
                      href={profile(provider)}
                      {...(source === "openrouter"
                        ? { target: "_blank", rel: "noreferrer" }
                        : {})}
                    >
                      {text.details}
                      <ChevronRight size={14} />
                    </a>
                  </footer>
                </article>
              ))}
            </div>
          )
        ) : (
          <div className="provider-directory-empty">
            <p>{text.noResults}</p>
            <button
              data-slot="provider-directory-button"
              onClick={clear}
              type="button"
            >
              {text.clear}
            </button>
          </div>
        )}
        <p className="provider-directory-attribution">
          {source === "openrouter" ? (
            <>
              <a
                href={publicProviderSnapshot.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                {text.publicSource}
              </a>{" "}
              · {publicProviderSnapshot.fetchedAtUtc.slice(0, 10)}.{" "}
              {text.publicNote}
            </>
          ) : (
            <>
              {text.localNote} <a href="/dashboard#byok">{text.configure}</a>
            </>
          )}
        </p>
        <details className="provider-directory-resources">
          <summary>{text.resources}</summary>
          {resources}
        </details>
      </div>
    </main>
  );
}
