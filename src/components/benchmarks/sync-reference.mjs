// Refresh only from the public page; never reuse local synthetic benchmark scores.
import { writeFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
const source = "https://openrouter.ai/benchmarks";
const response = await fetch(source);
if (!response.ok)
  throw new Error(`Reference request failed: ${response.status}`);
const doc = new JSDOM(await response.text()).window.document;
const sourceUrl = (value) => new URL(value, source).href;
function picture(img) {
  const url = new URL(img.getAttribute("src"), source);
  return {
    src:
      url.pathname === "/_next/image" ? url.searchParams.get("url") : url.href,
    alt: img.getAttribute("alt") ?? "",
  };
}
function metric(node) {
  if (!node) return null;
  const value = node.firstElementChild?.textContent?.trim();
  if (!value) return null;
  const labels = [...node.querySelectorAll("[title]")].map((label) =>
    label.getAttribute("title"),
  );
  const icons = [...node.querySelectorAll("img")].map(picture);
  return { value, labels, icons };
}
const rows = [...doc.querySelectorAll('a[href^="/benchmarks/"]')]
  .filter((a) => a.querySelector("h3"))
  .map((a) => {
    const cells = [...a.firstElementChild.children];
    const id = a.getAttribute("href").replace("/benchmarks/", "");
    const meta = cells[0].querySelectorAll("p")[1]?.textContent ?? "";
    const date = meta.match(/last run\s*(.+)$/)?.[1] ?? null;
    return {
      id,
      href: sourceUrl(a.getAttribute("href")),
      title: a.querySelector("h3").textContent,
      description: cells[0].querySelector("p")?.textContent ?? "",
      category: id.startsWith("media/")
        ? "media"
        : id === "tau2-bench-airline"
          ? "agents"
          : id === "gpqa-diamond"
            ? "reasoning"
            : "search",
      modelCount: Number(meta.match(/^(\d+)/)?.[1]),
      lastRun: date ? new Date(`${date} UTC`).toISOString().slice(0, 10) : null,
      samples: id.startsWith("media/")
        ? [...cells[1].querySelectorAll("img")].map(picture)
        : [],
      quality: id.startsWith("media/") ? null : metric(cells[1]),
      value: metric(cells[2]),
      speed: metric(cells[3]),
    };
  });
const hero = doc.querySelector("h1")?.parentElement;
const summary = hero?.querySelectorAll("p")[1]?.textContent ?? "";
const evaluations = summary.match(/([\d,]+) task evaluations/)?.[1];
const count = summary.match(/^(\d+) benchmarks/)?.[1];
const latest = summary.match(/last run\s*(.+)$/)?.[1];
if (
  !rows.length ||
  !evaluations ||
  Number(count) !== rows.length ||
  !latest ||
  rows.some(
    (row) =>
      !row.modelCount || !row.title || !row.value?.value || !row.speed?.value,
  )
)
  throw new Error(
    "Reference structure changed; inspect the page before refreshing.",
  );
const snapshot = {
  source,
  capturedAt: new Date().toISOString(),
  evaluationCount: Number(evaluations.replaceAll(",", "")),
  lastRun: new Date(`${latest} UTC`).toISOString().slice(0, 10),
  rows,
};
await writeFile(
  new URL("./openrouter-benchmarks.snapshot.json", import.meta.url),
  `${JSON.stringify(snapshot, null, 2)}\n`,
);
console.log(`Saved ${rows.length} source benchmark summaries.`);
