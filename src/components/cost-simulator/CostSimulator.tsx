import { Play, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChatModelIcon } from "#/components/chat/ChatModelIcon";
import { authClient } from "#/lib/auth-client";
import { useI18n } from "#/lib/i18n";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import {
  listCostComparisonModels,
  costSimulationCsv,
  readCostPrice,
  simulateModelCost,
  type CostHistory,
  type CostSimulationResult,
} from "#/lib/cost-simulator";
import { CostModelPicker } from "./CostModelPicker";
import { costSimulatorCopy } from "./cost-simulator-copy";

const models = listCostComparisonModels(openRouterDiscoverySnapshot.models);
const families = [
  {
    id: "anthropic",
    name: "Anthropic",
    families: [/claude-opus/, /claude-sonnet/, /claude-haiku/],
  },
  { id: "openai", name: "OpenAI", families: [/gpt.*sol/, /gpt.*mini/] },
  {
    id: "google",
    name: "Google",
    families: [/gemini.*flash(?!.*lite)/, /gemini.*pro/],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    families: [/v4.*flash/, /v4.*pro/, /v3\.2$/],
  },
  { id: "moonshotai", name: "MoonshotAI", families: [/kimi/] },
];
const created = new Map(
  openRouterDiscoverySnapshot.models.map((model) => [model.id, model.created]),
);
const groups = families.map((group) => ({
  ...group,
  models: group.families.flatMap((family) =>
    models
      .filter(
        (model) =>
          model.provider === group.id &&
          family.test(model.id) &&
          !/batch|extended|:|preview|thinking|lite|instruct|code/.test(
            model.id,
          ),
      )
      .sort((a, b) => (created.get(b.id) ?? 0) - (created.get(a.id) ?? 0))
      .slice(0, 1),
  ),
}));
const money = (amount: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount);
type LoadState = "loading" | "ready" | "unauthorized" | "failed";
export function CostSimulator() {
  const { data } = authClient.useSession();
  const userId = data?.user.id ?? null;
  return <CostSimulatorContent key={userId ?? "anonymous"} userId={userId} />;
}
function CostSimulatorContent({ userId }: { userId: string | null }) {
  const { locale } = useI18n(),
    copy = costSimulatorCopy[locale === "zh-CN" ? "zh-CN" : "en"];
  const [workspaces, setWorkspaces] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [workspace, setWorkspace] = useState(""),
    [source, setSource] = useState(""),
    [recent, setRecent] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]),
    [history, setHistory] = useState<CostHistory | null>(null);
  const [state, setState] = useState<LoadState>("loading"),
    [historyLoading, setHistoryLoading] = useState(false),
    [recentLoading, setRecentLoading] = useState(false);
  const [results, setResults] = useState<CostSimulationResult[] | null>(null),
    [running, setRunning] = useState(false),
    [retry, setRetry] = useState(0);
  const runAbort = useRef<AbortController | null>(null);
  function clearResults() {
    runAbort.current?.abort();
    setRunning(false);
    setResults(null);
  }
  useEffect(() => {
    const controller = new AbortController();
    setWorkspaces([]);
    setWorkspace("");
    setRecent([]);
    setSource("");
    setHistory(null);
    setState("loading");
    clearResults();
    fetch("/api/labs/cost-history", { signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setState("unauthorized");
          return;
        }
        if (!response.ok) throw new Error("history_unavailable");
        const data = (await response.json()) as {
          workspaces: Array<{ id: string; name: string }>;
        };
        if (controller.signal.aborted) return;
        setWorkspaces(data.workspaces);
        setWorkspace(data.workspaces[0]?.id ?? "");
        setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("failed");
      });
    return () => {
      controller.abort();
      runAbort.current?.abort();
    };
  }, [userId, retry]);
  useEffect(() => {
    if (!workspace) return;
    const controller = new AbortController();
    setRecent([]);
    setSource("");
    setHistory(null);
    setRecentLoading(true);
    clearResults();
    fetch(`/api/labs/cost-history?workspace=${encodeURIComponent(workspace)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("history_unavailable");
        const data = (await response.json()) as {
          workspaceId: string;
          models: string[];
        };
        if (!controller.signal.aborted && data.workspaceId === workspace) {
          setRecent(data.models);
          setState("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("failed");
      })
      .finally(() => {
        if (!controller.signal.aborted) setRecentLoading(false);
      });
    return () => controller.abort();
  }, [workspace]);
  useEffect(() => {
    if (!workspace || !source) {
      setHistoryLoading(false);
      return;
    }
    const controller = new AbortController();
    setHistory(null);
    setHistoryLoading(true);
    clearResults();
    fetch(
      `/api/labs/cost-history?workspace=${encodeURIComponent(workspace)}&model=${encodeURIComponent(source)}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("history_unavailable");
        const data = (await response.json()) as CostHistory;
        if (
          !controller.signal.aborted &&
          data.workspaceId === workspace &&
          data.model === source
        ) {
          setHistory(data);
          setState("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("failed");
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [workspace, source]);
  const selectedModels = useMemo(
    () =>
      selected.flatMap((id) => models.find((model) => model.id === id) ?? []),
    [selected],
  );
  function toggle(id: string) {
    clearResults();
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length < 8
          ? [...current, id]
          : current,
    );
  }
  async function run() {
    if (
      !history ||
      history.workspaceId !== workspace ||
      history.model !== source ||
      !selectedModels.length
    )
      return;
    runAbort.current?.abort();
    const controller = new AbortController();
    runAbort.current = controller;
    setRunning(true);
    setResults(null);
    const computed: CostSimulationResult[] = [];
    for (const model of selectedModels) {
      let payload: unknown = null;
      try {
        const response = await fetch(
          `/api/discovery/models/${model.id.split("/").map(encodeURIComponent).join("/")}`,
          { signal: controller.signal },
        );
        if (response.ok) payload = await response.json();
      } catch {
        /* A failed public price lookup falls back to the labeled catalog snapshot. */
      }
      if (controller.signal.aborted) return;
      computed.push(
        simulateModelCost(
          history.rows,
          model.id,
          readCostPrice(model, payload),
        ),
      );
    }
    if (!controller.signal.aborted) {
      setResults(computed);
      setRunning(false);
    }
  }
  function exportCsv() {
    if (!results) return;
    const url = URL.createObjectURL(
      new Blob([costSimulationCsv(source, results)], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "cost-simulation.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <main className="cost-simulator-page" lang={locale}>
      <header className="cost-simulator-heading">
        <h1>{copy.title}</h1>
        <p>{copy.subtitle}</p>
      </header>
      <section className="cost-simulator-form" aria-label={copy.title}>
        {workspaces.length > 0 && (
          <div className="cost-workspace">
            <label htmlFor="cost-workspace">{copy.workspace}</label>
            <select
              id="cost-workspace"
              value={workspace}
              onChange={(event) => {
                clearResults();
                setHistory(null);
                setRecent([]);
                setSource("");
                setWorkspace(event.target.value);
              }}
            >
              {workspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="cost-field">
          <label htmlFor="cost-source">{copy.source}</label>
          <CostModelPicker
            id="cost-source"
            label={copy.source}
            placeholder={
              source
                ? (models.find((model) => model.id === source)?.name ?? source)
                : copy.recent
            }
            modelIds={recent}
            selected={source ? [source] : []}
            disabled={state !== "ready" || recentLoading}
            onPick={(id) => {
              clearResults();
              setHistory(null);
              setSource(id);
            }}
          />
          <div className="cost-source-status" role="status">
            {state === "loading" || historyLoading || recentLoading ? (
              copy.loading
            ) : state === "unauthorized" ? (
              <>
                {copy.login}{" "}
                <a href={`/login?locale=${locale}`}>{copy.signIn}</a>
              </>
            ) : state === "failed" ? (
              <>
                {copy.failed}{" "}
                <button
                  type="button"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  {copy.retry}
                </button>
              </>
            ) : !workspace ? (
              copy.noWorkspace
            ) : !recent.length ? (
              copy.empty
            ) : history ? (
              `${history.rows.length} ${copy.samples}.`
            ) : null}
          </div>
        </div>
        <div className="cost-field">
          <div className="cost-compare-label">
            <label htmlFor="cost-target">{copy.compare}</label>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearResults();
                  setSelected([]);
                }}
              >
                {copy.clear}
              </button>
            )}
          </div>
          {selectedModels.length > 0 && (
            <div className="cost-selected">
              {selectedModels.map((model) => (
                <button
                  type="button"
                  key={model.id}
                  onClick={() => toggle(model.id)}
                  aria-label={`${copy.remove} ${model.name}`}
                >
                  {model.name}
                  <X size={13} />
                </button>
              ))}
            </div>
          )}
          <CostModelPicker
            id="cost-target"
            label={copy.compare}
            placeholder={copy.select}
            modelIds={models
              .filter((model) => !selected.includes(model.id))
              .map((model) => model.id)}
            selected={selected}
            disabled={selected.length >= 8}
            onPick={toggle}
          />
          <div className="cost-provider-groups">
            {groups.map((group) => (
              <div className="cost-provider-row" key={group.id}>
                <span>
                  <ChatModelIcon
                    model={{ id: `${group.id}/model` }}
                    size={16}
                  />
                  {group.name}
                </span>
                <div>
                  {group.models.map((model) => (
                    <button
                      type="button"
                      key={model.id}
                      aria-pressed={selected.includes(model.id)}
                      disabled={
                        selected.length >= 8 && !selected.includes(model.id)
                      }
                      onClick={() => toggle(model.id)}
                    >
                      {model.name.replace(/^[^:]+:\s*/, "")}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {selected.length >= 8 && <p className="cost-help">{copy.limit}</p>}
        </div>
        <button
          className="cost-run"
          type="button"
          disabled={
            running ||
            historyLoading ||
            recentLoading ||
            !history ||
            !selected.length ||
            !history.rows.length ||
            state !== "ready"
          }
          onClick={() => void run()}
        >
          <Play size={15} />
          {running ? copy.running : copy.run}
        </button>
      </section>
      {results && (
        <section className="cost-results" aria-labelledby="cost-results-title">
          <div className="cost-results-heading">
            <h2 id="cost-results-title">{copy.results}</h2>
            <button type="button" onClick={exportCsv}>
              {copy.export}
            </button>
          </div>
          <p>
            {results[0].sampleCount} {copy.used} · {results[0].excludedCount}{" "}
            {copy.excluded}
          </p>
          {results[0].sampleCount ? (
            <>
              <div className="cost-source-total">
                <span>{copy.actual}</span>
                <strong>{money(results[0].actualUsd)}</strong>
                <small>
                  {results[0].inputTokens.toLocaleString()} {copy.input} ·{" "}
                  {results[0].outputTokens.toLocaleString()} {copy.output}
                </small>
              </div>
              <div className="cost-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{copy.model}</th>
                      <th>{copy.estimate}</th>
                      <th>{copy.difference}</th>
                      <th>{copy.change}</th>
                      <th>{copy.price}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((result) => (
                      <tr key={result.modelId}>
                        <td>
                          {models.find((model) => model.id === result.modelId)
                            ?.name ?? result.modelId}
                        </td>
                        <td>{money(result.estimatedUsd)}</td>
                        <td>
                          {result.estimatedUsd - result.actualUsd > 0
                            ? "+"
                            : ""}
                          {money(result.estimatedUsd - result.actualUsd)}
                        </td>
                        <td>
                          {result.actualUsd > 0
                            ? `${((result.estimatedUsd / result.actualUsd - 1) * 100).toFixed(1)}%`
                            : "—"}
                        </td>
                        <td>
                          {result.price.source === "endpoint_median"
                            ? `${copy.median} (${result.price.endpointCount})`
                            : copy.catalog}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p>{copy.noEligible}</p>
          )}
        </section>
      )}
      <footer className="cost-methodology">
        <p>{copy.note}</p>
        <p>
          {copy.scoped} {copy.snapshot}:{" "}
          <time dateTime={openRouterDiscoverySnapshot.fetchedAt}>
            {openRouterDiscoverySnapshot.fetchedAt.slice(0, 10)}
          </time>
          .
        </p>
      </footer>
    </main>
  );
}
