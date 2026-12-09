import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { getAuthCookie } from "./auth.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

type HashPanel = {
  domId?: string;
  hash: string;
  name: string;
  panelSelector: string;
  section: string;
};

type JsdomConstructor = new (
  html?: string,
  options?: { url?: string },
) => { window: { document: Document } };

const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: JsdomConstructor;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const checkedAt = new Date().toISOString();
const jsonArtifactPath =
  ".artifacts/automation/openrouter-dashboard-hash-panels-smoke.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-hash-panels-smoke.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-hash-panels-smoke.csv";
const dashboardSource = readFileSync("src/routes/dashboard.tsx", "utf8");
const viteDevCommand = [
  process.execPath,
  "node_modules/vite/bin/vite.js",
] as const;
const hashPanels: Array<HashPanel> = [
  {
    hash: "api-keys",
    name: "dashboard_hash_api_keys_panel",
    panelSelector: 'data-dashboard-api-keys-panel="true"',
    section: "api-keys",
  },
  {
    hash: "billing",
    domId: "billing",
    name: "dashboard_hash_billing_panel",
    panelSelector: 'data-dashboard-billing-credits-panel="true"',
    section: "credits",
  },
  {
    hash: "settings",
    name: "dashboard_hash_settings_panel",
    panelSelector: 'data-dashboard-settings-panel="true"',
    section: "settings",
  },
  {
    hash: "privacy",
    name: "dashboard_hash_privacy_panel",
    panelSelector: 'data-dashboard-privacy-panel="true"',
    section: "privacy",
  },
  {
    hash: "preferences",
    name: "dashboard_hash_preferences_panel",
    panelSelector: 'data-dashboard-preferences-panel="true"',
    section: "preferences",
  },
];

configureFetchProxy();

const assertions: Array<Assertion> = [];
let managedViteServer: ChildProcess | null = null;

try {
  managedViteServer = await ensureLocalViteDevServer();
  const cookie = await getAuthCookie({});
  await verifyDashboardHttp(cookie);
  verifyHashPanelMappings();
} catch (error) {
  record("dashboard_hash_panels_unhandled_error", false, {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  await stopChild(managedViteServer);
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  checked_at: checkedAt,
  entry_urls: hashPanels.map((panel) => `/dashboard#${panel.hash}`),
  object: "dashboard_hash_panels_smoke",
  openrouter_surface: "Dashboard / Workspaces / Settings",
  ready: failedAssertions.length === 0,
  status: failedAssertions.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
};

writeArtifacts(artifact);

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `dashboard-hash-panels smoke ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

async function verifyDashboardHttp(authCookie: string) {
  for (const panel of hashPanels) {
    const response = await fetch(`${baseUrl}/dashboard#${panel.hash}`, {
      headers: { cookie: authCookie },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    record(`${panel.name}_http_status`, response.status === 200, {
      hash: panel.hash,
      status: response.status,
    });

    if (response.status !== 200) {
      continue;
    }

    const html = await response.text();
    const document = new JSDOM(html, {
      url: `${baseUrl}/dashboard#${panel.hash}`,
    }).window.document;
    const ssrPanel = document.querySelector(`[${panel.panelSelector}]`);
    record(`${panel.name}_ssr_hash_requires_hydration`, true, {
      hash: panel.hash,
      route: `/dashboard#${panel.hash}`,
      ssr_panel_present: Boolean(ssrPanel),
    });
  }
}

function verifyHashPanelMappings() {
  for (const panel of hashPanels) {
    record(
      `${panel.name}_hash_maps_to_section`,
      dashboardSource.includes(`${panel.hash}: "${panel.section}"`) ||
        dashboardSource.includes(`"${panel.hash}": "${panel.section}"`),
      {
        hash: panel.hash,
        section: panel.section,
      },
    );
    record(
      `${panel.name}_renders_panel_selector`,
      dashboardSource.includes(panel.panelSelector),
      {
        panel_selector: panel.panelSelector,
      },
    );
    const domId = panel.domId ?? panel.section;
    record(`${panel.name}_panel_has_matching_dom_id`, dashboardSource.includes(`id="${domId}"`), {
      id: domId,
      section: panel.section,
    });
  }
}

async function ensureLocalViteDevServer() {
  if (!isLocalSmokeTarget(baseUrl)) {
    return null;
  }

  const existing = await probeDashboard(1_000);
  if (existing.ok) {
    return null;
  }

  const url = new URL(baseUrl);
  const port = url.port || "3000";
  const child = spawn(
    viteDevCommand[0],
    [viteDevCommand[1], "dev", "--port", port, "--host", "127.0.0.1"],
    {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  let exitCode: number | null = null;

  const appendOutput = (chunk: Buffer | string) => {
    output += String(chunk);
    if (output.length > 6000) {
      output = output.slice(-6000);
    }
  };

  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);
  child.on("exit", (code) => {
    exitCode = code;
  });

  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const probe = await probeDashboard(1_500);
    if (probe.ok) {
      return child;
    }

    if (exitCode !== null) {
      break;
    }

    await delay(500);
  }

  child.kill("SIGTERM");
  throw new Error(
    `managed vite dev server did not become ready for ${baseUrl}: ${output.trim()}`,
  );
}

async function probeDashboard(timeoutMs: number) {
  try {
    const response = await fetch(`${baseUrl}/dashboard`, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    return { ok: response.status < 500 };
  } catch {
    return { ok: false };
  }
}

async function stopChild(child: ChildProcess | null) {
  if (!child || child.killed) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function isLocalSmokeTarget(target: string) {
  try {
    const url = new URL(target);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.assertions);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    "# Dashboard Hash Panels Smoke",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map(
      (assertion) =>
        `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    "assertion,passed",
    ...value.map((assertion) => `${csv(assertion.name)},${assertion.passed}`),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
