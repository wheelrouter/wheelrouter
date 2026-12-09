import snapshot from "./openrouter-benchmarks.snapshot.json";
import { wantsOpenRouterJson } from "#/lib/openrouter-root-negotiation";

export const benchmarkCategories = [
  "all",
  "agents",
  "media",
  "reasoning",
  "search",
] as const;
export type BenchmarkCategory = (typeof benchmarkCategories)[number];
export const benchmarkSnapshot = snapshot;
export type BenchmarkSummary = (typeof snapshot.rows)[number];
export type BenchmarkMetric = NonNullable<BenchmarkSummary["quality"]>;
export function parseBenchmarkCategory(value: unknown): BenchmarkCategory {
  return typeof value === "string" &&
    benchmarkCategories.some((category) => category === value)
    ? (value as BenchmarkCategory)
    : "all";
}
export function filterBenchmarks(category: BenchmarkCategory) {
  return snapshot.rows.filter(
    (row) => category === "all" || row.category === category,
  );
}
// Existing curl/SDK consumers without an HTML Accept header retain the JSON API.
export function wantsBenchmarkPage(request: Request) {
  return (
    request.headers.get("accept")?.toLowerCase().includes("text/html") ===
      true && !wantsOpenRouterJson(request)
  );
}
export const benchmarkCopy = {
  en: {
    title: "Benchmarks",
    description:
      "Independent, reproducible measurements of the knobs you can actually set on an OpenRouter request: models, providers, search engines, and tool budgets. Every score links to the configuration, costs, and telemetry behind it.",
    count: "benchmarks",
    evaluations: "task evaluations",
    lastRun: "last run",
    models: "models",
    api: "Benchmarks API",
    apiBody: "Fetch benchmark results and metadata via the API",
    categories: ["All", "Agents", "Media", "Reasoning", "Search"],
    groups: ["Agents & tools", "Media", "Reasoning", "Search"],
    media:
      "Generated images, clips and speech, graded against the request and priced per output.",
    columns: ["Benchmark", "Quality", "Value", "Speed"],
    samples: "Samples",
    filter: "Benchmark category",
    source: "OpenRouter public benchmark snapshot",
    captured: "captured",
    details: "Results and configuration on OpenRouter",
    footerStart: "For usage-based views of models, see the",
    rankings: "model rankings",
    and: "and the",
    modelsLink: "full model list",
    descriptions: {} as Record<string, string>,
  },
  "zh-CN": {
    title: "基准测试",
    description:
      "独立、可复现的测量，涵盖 OpenRouter 请求中可调整的模型、服务商、搜索引擎和工具预算。每项得分都链接到对应配置、成本与运行记录。",
    count: "项基准测试",
    evaluations: "次任务评估",
    lastRun: "最近运行",
    models: "个模型",
    api: "基准测试 API",
    apiBody: "通过 API 获取基准测试结果及元数据",
    categories: ["全部", "智能体", "媒体", "推理", "搜索"],
    groups: ["智能体与工具", "媒体", "推理", "搜索"],
    media: "生成图像、视频与语音，按请求进行评估，并按输出计价。",
    columns: ["基准测试", "质量", "性价比", "速度"],
    samples: "示例",
    filter: "基准测试分类",
    source: "OpenRouter 公开基准测试快照",
    captured: "采集于",
    details: "在 OpenRouter 查看结果与配置",
    footerStart: "如需查看模型用量，请浏览",
    rankings: "模型排行榜",
    and: "与",
    modelsLink: "完整模型列表",
    descriptions: {
      "tau2-bench-airline": "在严格策略约束下执行工具调用的多轮服务智能体。",
      "media/images":
        "使用深度、方向、计数与画面文字等高难度提示测试图像生成。",
      "media/videos": "在统一时长与分辨率下比较各模型生成的六秒视频。",
      "gpqa-diamond": "难以通过检索回答、需要仔细推理的研究生级科学问题。",
      browsecomp: "通过持续的多步研究，寻找互联网上难以定位的事实。",
      deepsearchqa: "答案为列表的问题，评估完整检索能力，避免无关内容。",
      hle: "将“人类最后的考试”作为搜索基准，利用实时搜索回答专家级问题。",
      widesearch: "填写完整表格，按答案项准确率对部分匹配计分。",
    } as Record<string, string>,
  },
} as const;
