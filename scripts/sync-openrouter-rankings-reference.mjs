/** Refresh the attributed CC BY 4.0 public rankings snapshot.
 * Only public endpoints observed in OpenRouter's shipped rankings client are used.
 * Does not read credentials, call inference, or change the local usage database.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const destination = fileURLToPath(
  new URL(
    "../src/components/rankings/openrouter-rankings.snapshot.json",
    import.meta.url,
  ),
);
const previous = JSON.parse(await readFile(destination, "utf8"));
const base = "https://openrouter.ai/api/frontend/v1/rankings/";
const apiSources = {};
async function get(name, endpoint) {
  apiSources[name] = base + endpoint;
  const response = await fetch(base + endpoint, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const json = await response.json();
  if (!json.data || json.error)
    throw new Error(`${name}: missing public dataset`);
  return json.data;
}
const modalities = [
  "image",
  "embeddings",
  "rerank",
  "video",
  "speech",
  "transcription",
  "batch",
];
const chartEndpoints = {
  chart: "model-rankings-chart",
  ...Object.fromEntries(
    modalities.map((m) => [
      m,
      m === "batch"
        ? "model-rankings-chart?traffic=batch&modality=all&metric=requests"
        : `modality-chart?routeSegment=${m}`,
    ]),
  ),
  languages: "natural-language?tag=English",
  languagesChinese: "natural-language?tag=Chinese",
  programming: "programming-language?tag=Python",
  programmingJavaScript: "programming-language?tag=JavaScript",
  context: "context-length?bucket=10K",
  context100K: "context-length?bucket=100K",
  tools: "tools",
  images: "images",
};
for (const name of previous.options.languages)
  chartEndpoints[`language:${name}`] =
    `natural-language?tag=${encodeURIComponent(name)}`;
for (const name of previous.options.programming)
  chartEndpoints[`programming:${name}`] =
    `programming-language?tag=${encodeURIComponent(name)}`;
for (const name of previous.options.context)
  chartEndpoints[`context:${name}`] = `context-length?bucket=${name}`;
const charts = {};
for (const [name, endpoint] of Object.entries(chartEndpoints)) {
  const result = await get(name, endpoint);
  const points = Array.isArray(result) ? result : result.data;
  if (
    !Array.isArray(points) ||
    points.some(
      (p) =>
        typeof p.x !== "string" ||
        !p.ys ||
        Object.values(p.ys).some(
          (v) => typeof v !== "number" || !Number.isFinite(v) || v < 0,
        ),
    )
  )
    throw new Error(`${name}: invalid chart points`);
  charts[name] = points;
}
const leaderboards = {};
let through = "";
for (const modality of ["text", ...modalities]) {
  for (const period of ["day", "week", "month"]) {
    const name = modality === "text" ? period : `${modality}-${period}`;
    const endpoint =
      modality === "text"
        ? `models?view=${period}`
        : modality === "batch"
          ? `models?traffic=batch&modality=all&metric=requests&view=${period}`
          : `modality-models?routeSegment=${modality}&view=${period}`;
    const rows = await get(name, endpoint);
    if (!Array.isArray(rows)) throw new Error(`${name}: expected ranking rows`);
    const unique = new Map();
    for (const row of rows) {
      if (
        typeof row.model_permaslug !== "string" ||
        typeof row.count !== "number"
      )
        throw new Error(`${name}: invalid ranking row`);
      through = [through, row.date.slice(0, 10)].sort().at(-1);
      const id = row.variant_permaslug || row.model_permaslug;
      unique.set(id, {
        model_permaslug: id,
        total_prompt_tokens: row.total_prompt_tokens,
        total_completion_tokens: row.total_completion_tokens,
        count: row.count,
        change: row.change,
      });
    }
    leaderboards[name] = [...unique.values()];
  }
}
const [tasks, cost, performance, benchmarkData] = await Promise.all([
  get("tasks", "task-spend"),
  get("cost", "session-cost"),
  get("performance", "performance"),
  get("benchmarks", "benchmarks"),
]);
for (const metric of Object.values(tasks)) {
  metric.tasks = metric.tasks.slice(0, 12);
  for (const task of metric.tasks) task.models = task.models.slice(0, 3);
}

const snapshot = {
  source: "https://openrouter.ai/rankings",
  license: "https://creativecommons.org/licenses/by/4.0/",
  fetchedAt: new Date().toISOString(),
  through,
  apiSources,
  charts,
  leaderboards,
  modelLinks: previous.modelLinks,
  modelOpenness: previous.modelOpenness,
  options: previous.options,
  benchmarkPrices: benchmarkData.weightedInputPrices,
  benchmarkRequestCosts: benchmarkData.costPerRequest,
  tasks,
  cost,
  performance,
  benchmarks: benchmarkData.aaData.intelligence,
};
await writeFile(destination, `${JSON.stringify(snapshot)}\n`);
console.log(
  `Updated attributed rankings snapshot: ${Object.keys(charts).length} charts, ${Object.keys(leaderboards).length} leaderboards; through ${through}.`,
);
