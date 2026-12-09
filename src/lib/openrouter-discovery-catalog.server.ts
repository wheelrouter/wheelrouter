import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import {
  buildOpenRouterDiscoverySnapshotFromLists,
  OPENROUTER_DISCOVERY_LIST_URLS,
  renderOpenRouterDiscoverySnapshotModule,
} from "#/lib/openrouter-discovery-catalog";

export async function syncOpenRouterDiscoveryCatalog(input: {
  checkOnly?: boolean;
  fetchImpl?: typeof fetch;
  fetchedAt?: string;
  outputPath: string;
}) {
  const fetchImpl = input.fetchImpl ?? fetch;
  const requestInit = {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  } satisfies RequestInit;
  const listResponses = await Promise.all(
    OPENROUTER_DISCOVERY_LIST_URLS.map((url) => fetchImpl(url, requestInit)),
  );
  const failedResponses = listResponses
    .map((response, index) => ({
      status: response.status,
      url: OPENROUTER_DISCOVERY_LIST_URLS[index],
    }))
    .filter((response) => response.status < 200 || response.status >= 300);

  if (failedResponses.length > 0) {
    throw new Error(
      `OpenRouter discovery sync failed: ${failedResponses
        .map((response) => `${response.url}=${response.status}`)
        .join(", ")}.`,
    );
  }

  const snapshot = buildOpenRouterDiscoverySnapshotFromLists({
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
    listPayloads: await Promise.all(
      listResponses.map((response) => response.json()),
    ),
  });

  if (input.checkOnly) {
    return { snapshot, wrote: false } as const;
  }

  const temporaryPath = `${input.outputPath}.${randomUUID()}.tmp`;
  await mkdir(dirname(input.outputPath), { recursive: true });
  try {
    await writeFile(
      temporaryPath,
      renderOpenRouterDiscoverySnapshotModule(snapshot),
      { encoding: "utf8", flag: "wx" },
    );
    await rename(temporaryPath, input.outputPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }

  return { snapshot, wrote: true } as const;
}
