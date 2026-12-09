const OPENROUTER_ORIGIN = "https://openrouter.ai";
const DESCRIPTION_TIMEOUT_MS = 8_000;
const MAX_HTML_LENGTH = 2_000_000;
const MAX_EMBEDDED_SCRIPT_LENGTH = 256_000;
const MAX_EMBEDDED_OBJECT_LENGTH = 128_000;
const MAX_DESCRIPTION_LENGTH = 20_000;
const MAX_DESCRIPTION_CANDIDATES = 64;
const MAX_PAYLOAD_NODES = 5_000;

export type OpenRouterModelDescriptionSource =
  | "catalog"
  | "model-page-payload"
  | "model-page-visible"
  | "model-page-json-ld"
  | "model-page-meta";

export type OpenRouterModelDescriptionResult = {
  completeness: "full" | "summary";
  description: string;
  isSummary: boolean;
  source: OpenRouterModelDescriptionSource;
  sourceUrl: string | null;
};

export async function resolveOpenRouterModelDescription(
  modelId: string,
  catalogDescription: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OpenRouterModelDescriptionResult> {
  const normalizedCatalogDescription = normalizeDescription(catalogDescription);
  if (!isTruncatedDescription(normalizedCatalogDescription)) {
    return createResult(normalizedCatalogDescription, false, "catalog", null);
  }

  const sourceUrl = buildOfficialModelUrl(modelId);
  if (!sourceUrl) {
    return createResult(normalizedCatalogDescription, true, "catalog", null);
  }

  let response: Response;
  try {
    response = await fetchImpl(sourceUrl, {
      headers: {
        accept: "text/html,application/xhtml+xml",
      },
      redirect: "error",
      signal: AbortSignal.timeout(DESCRIPTION_TIMEOUT_MS),
    });
  } catch {
    return createResult(
      normalizedCatalogDescription,
      true,
      "catalog",
      sourceUrl,
    );
  }

  if (
    !response.ok ||
    !isOfficialOpenRouterResponse(response) ||
    exceedsMaximumContentLength(response)
  ) {
    return createResult(
      normalizedCatalogDescription,
      true,
      "catalog",
      sourceUrl,
    );
  }

  let html: string;
  try {
    const boundedHtml = await readBoundedResponseText(response);
    if (boundedHtml === null) {
      return createResult(
        normalizedCatalogDescription,
        true,
        "catalog",
        sourceUrl,
      );
    }
    html = boundedHtml;
  } catch {
    return createResult(
      normalizedCatalogDescription,
      true,
      "catalog",
      sourceUrl,
    );
  }

  const payloadDescription = findReliableExpansion(
    extractModelPayloadDescriptions(html, modelId),
    normalizedCatalogDescription,
  );
  if (payloadDescription) {
    return createResult(
      payloadDescription,
      false,
      "model-page-payload",
      sourceUrl,
    );
  }

  const visibleDescription = findReliableExpansion(
    extractVisibleParagraphDescriptions(html),
    normalizedCatalogDescription,
  );
  if (visibleDescription) {
    return createResult(
      visibleDescription,
      false,
      "model-page-visible",
      sourceUrl,
    );
  }

  const jsonLdDescription = findReliableExpansion(
    extractJsonLdDescriptions(html),
    normalizedCatalogDescription,
  );
  if (jsonLdDescription) {
    return createResult(
      jsonLdDescription,
      false,
      "model-page-json-ld",
      sourceUrl,
    );
  }

  const metaDescription = findReliableExpansion(
    extractMetaDescriptions(html),
    normalizedCatalogDescription,
  );
  if (metaDescription) {
    return createResult(metaDescription, false, "model-page-meta", sourceUrl);
  }

  return createResult(normalizedCatalogDescription, true, "catalog", sourceUrl);
}

export function isTruncatedDescription(description: string): boolean {
  return (
    description.trim().length === 0 || /(?:\.\.\.|…)\s*$/.test(description)
  );
}

function createResult(
  description: string,
  isSummary: boolean,
  source: OpenRouterModelDescriptionSource,
  sourceUrl: string | null,
): OpenRouterModelDescriptionResult {
  return {
    completeness: isSummary ? "summary" : "full",
    description,
    isSummary,
    source,
    sourceUrl,
  };
}

function buildOfficialModelUrl(modelId: string): string | null {
  const segments = modelId.split("/");
  if (
    segments.length !== 2 ||
    !segments.every((segment) => /^[A-Za-z0-9._~:-]+$/.test(segment))
  ) {
    return null;
  }

  const [provider, model] = segments;
  return `${OPENROUTER_ORIGIN}/${encodeURIComponent(provider)}/${encodeURIComponent(model)}`;
}

function isOfficialOpenRouterResponse(response: Response): boolean {
  if (!response.url) {
    return true;
  }

  try {
    return new URL(response.url).origin === OPENROUTER_ORIGIN;
  } catch {
    return false;
  }
}

function exceedsMaximumContentLength(response: Response): boolean {
  const contentLength = Number(response.headers.get("content-length"));
  return Number.isFinite(contentLength) && contentLength > MAX_HTML_LENGTH;
}

async function readBoundedResponseText(
  response: Response,
): Promise<string | null> {
  if (!response.body) {
    const html = await response.text();
    return html.length <= MAX_HTML_LENGTH ? html : null;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let byteLength = 0;
  let html = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        html += decoder.decode();
        return html.length <= MAX_HTML_LENGTH ? html : null;
      }

      byteLength += value.byteLength;
      if (byteLength > MAX_HTML_LENGTH) {
        await reader.cancel();
        return null;
      }

      html += decoder.decode(value, { stream: true });
      if (html.length > MAX_HTML_LENGTH) {
        await reader.cancel();
        return null;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function extractModelPayloadDescriptions(
  html: string,
  modelId: string,
): string[] {
  const descriptions: string[] = [];
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

  for (const match of html.matchAll(scriptPattern)) {
    if (descriptions.length >= MAX_DESCRIPTION_CANDIDATES) {
      break;
    }

    const attributes = parseAttributes(match[1] ?? "");
    const script = match[2] ?? "";
    if (
      attributes.type?.toLowerCase() === "application/ld+json" ||
      script.length === 0 ||
      script.length > MAX_EMBEDDED_SCRIPT_LENGTH
    ) {
      continue;
    }

    if (attributes.type?.toLowerCase() === "application/json") {
      try {
        collectMatchingModelDescriptions(
          JSON.parse(script),
          modelId,
          descriptions,
        );
      } catch {
        // Invalid inert JSON data is ignored.
      }
      continue;
    }

    const flightPayload = parseNextFlightPayload(script);
    if (flightPayload) {
      collectDescriptionsFromFlightPayload(
        flightPayload,
        modelId,
        descriptions,
      );
    }
  }

  return descriptions;
}

function parseNextFlightPayload(script: string): string | null {
  const trimmedScript = script.trim().replace(/;\s*$/, "");
  const prefix = "self.__next_f.push(";
  if (
    !trimmedScript.startsWith(prefix) ||
    !trimmedScript.endsWith(")") ||
    trimmedScript.length > MAX_EMBEDDED_SCRIPT_LENGTH
  ) {
    return null;
  }

  const serializedArguments = trimmedScript.slice(prefix.length, -1);

  try {
    const parsed = JSON.parse(serializedArguments);
    return Array.isArray(parsed) && typeof parsed[1] === "string"
      ? parsed[1]
      : null;
  } catch {
    return null;
  }
}

function collectDescriptionsFromFlightPayload(
  payload: string,
  modelId: string,
  descriptions: string[],
): void {
  if (payload.length > MAX_EMBEDDED_SCRIPT_LENGTH) {
    return;
  }

  const modelPropertyPattern = /"model"\s*:\s*/g;
  for (const match of payload.matchAll(modelPropertyPattern)) {
    if (descriptions.length >= MAX_DESCRIPTION_CANDIDATES) {
      return;
    }

    const objectStart = (match.index ?? 0) + match[0].length;
    if (payload[objectStart] !== "{") {
      continue;
    }

    const serializedModel = readBoundedJsonObject(payload, objectStart);
    if (!serializedModel) {
      continue;
    }

    try {
      collectMatchingModelDescriptions(
        JSON.parse(serializedModel),
        modelId,
        descriptions,
      );
    } catch {
      // Malformed or non-JSON React Flight fragments are ignored.
    }
  }
}

function readBoundedJsonObject(source: string, start: number): string | null {
  let depth = 0;
  let escaped = false;
  let inString = false;

  for (
    let index = start;
    index < source.length && index - start <= MAX_EMBEDDED_OBJECT_LENGTH;
    index += 1
  ) {
    const character = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, index + 1);
      }
    }
  }

  return null;
}

function collectMatchingModelDescriptions(
  value: unknown,
  modelId: string,
  descriptions: string[],
): void {
  let visitedNodes = 0;

  function visit(current: unknown, depth: number): void {
    if (
      depth > 12 ||
      visitedNodes >= MAX_PAYLOAD_NODES ||
      descriptions.length >= MAX_DESCRIPTION_CANDIDATES
    ) {
      return;
    }
    visitedNodes += 1;

    if (Array.isArray(current)) {
      for (const entry of current) {
        visit(entry, depth + 1);
      }
      return;
    }

    if (!current || typeof current !== "object") {
      return;
    }

    const record = current as Record<string, unknown>;
    const identifier =
      record.slug ?? record.id ?? record.modelId ?? record.model_id;
    if (
      identifier === modelId &&
      typeof record.description === "string" &&
      record.description.length <= MAX_DESCRIPTION_LENGTH
    ) {
      descriptions.push(normalizeDescription(record.description));
    }

    for (const entry of Object.values(record)) {
      visit(entry, depth + 1);
    }
  }

  visit(value, 0);
}

function extractVisibleParagraphDescriptions(html: string): string[] {
  const descriptions: string[] = [];
  const visibleHtml = html.replace(
    /<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    " ",
  );
  const paragraphPattern = /<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi;

  for (const match of visibleHtml.matchAll(paragraphPattern)) {
    if (descriptions.length >= MAX_DESCRIPTION_CANDIDATES) {
      break;
    }

    const paragraphHtml = match[1] ?? "";
    if (paragraphHtml.length > MAX_DESCRIPTION_LENGTH * 4) {
      continue;
    }

    const text = normalizeDescription(
      paragraphHtml.replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]*>/g, " "),
    );
    if (text && text.length <= MAX_DESCRIPTION_LENGTH) {
      descriptions.push(text);
    }
  }

  return descriptions;
}

function extractJsonLdDescriptions(html: string): string[] {
  const descriptions: string[] = [];
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

  for (const match of html.matchAll(scriptPattern)) {
    if (descriptions.length >= MAX_DESCRIPTION_CANDIDATES) {
      break;
    }

    const attributes = parseAttributes(match[1] ?? "");
    const script = match[2] ?? "";
    if (
      attributes.type?.toLowerCase() !== "application/ld+json" ||
      script.length > MAX_EMBEDDED_SCRIPT_LENGTH
    ) {
      continue;
    }

    try {
      collectDescriptionValues(JSON.parse(script), descriptions);
    } catch {
      // Invalid JSON-LD is ignored so metadata fallback remains available.
    }
  }

  return descriptions;
}

function collectDescriptionValues(
  value: unknown,
  descriptions: string[],
): void {
  let visitedNodes = 0;

  function visit(current: unknown, depth: number): void {
    if (
      depth > 12 ||
      visitedNodes >= MAX_PAYLOAD_NODES ||
      descriptions.length >= MAX_DESCRIPTION_CANDIDATES
    ) {
      return;
    }
    visitedNodes += 1;

    if (Array.isArray(current)) {
      for (const entry of current) {
        visit(entry, depth + 1);
      }
      return;
    }

    if (!current || typeof current !== "object") {
      return;
    }

    for (const [key, entry] of Object.entries(current)) {
      if (key === "description" && typeof entry === "string") {
        if (entry.length <= MAX_DESCRIPTION_LENGTH) {
          descriptions.push(normalizeDescription(entry));
        }
        continue;
      }
      visit(entry, depth + 1);
    }
  }

  visit(value, 0);
}

function extractMetaDescriptions(html: string): string[] {
  const descriptions: string[] = [];
  const metaPattern = /<meta\b([^>]*)>/gi;

  for (const match of html.matchAll(metaPattern)) {
    if (descriptions.length >= MAX_DESCRIPTION_CANDIDATES) {
      break;
    }

    const attributes = parseAttributes(match[1] ?? "");
    const key = (attributes.name ?? attributes.property ?? "").toLowerCase();
    if (
      key !== "description" &&
      key !== "og:description" &&
      key !== "twitter:description"
    ) {
      continue;
    }

    if (
      attributes.content &&
      attributes.content.length <= MAX_DESCRIPTION_LENGTH
    ) {
      descriptions.push(normalizeDescription(attributes.content));
    }
  }

  return descriptions;
}

function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const attributePattern =
    /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  for (const match of source.matchAll(attributePattern)) {
    const name = (match[1] ?? "").toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attributes[name] = decodeHtmlEntities(value);
  }

  return attributes;
}

function findReliableExpansion(
  candidates: string[],
  catalogDescription: string,
): string | null {
  const reliableCandidates = candidates.filter((candidate) =>
    isReliableExpansion(candidate, catalogDescription),
  );
  reliableCandidates.sort((left, right) => right.length - left.length);
  return reliableCandidates[0] ?? null;
}

function isReliableExpansion(
  candidate: string,
  catalogDescription: string,
): boolean {
  if (
    !candidate ||
    isTruncatedDescription(candidate) ||
    candidate.length > MAX_DESCRIPTION_LENGTH ||
    candidate.length < catalogDescription.length + 24 ||
    /<\s*\/?\s*(?:script|iframe|object|embed|style)\b/i.test(candidate)
  ) {
    return false;
  }

  const catalogPrefix = normalizeForComparison(
    catalogDescription.replace(/(?:\.\.\.|…)\s*$/, ""),
  ).slice(0, 160);
  const normalizedCandidate = normalizeForComparison(candidate);

  return (
    catalogPrefix.length >= 24 && normalizedCandidate.startsWith(catalogPrefix)
  );
}

function normalizeDescription(description: string): string {
  return decodeHtmlEntities(description).replace(/\s+/g, " ").trim();
}

function normalizeForComparison(description: string): string {
  return description
    .normalize("NFKC")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|apos|gt|lt|nbsp|quot);/gi,
    (entity, code: string) => {
      const normalizedCode = code.toLowerCase();
      if (normalizedCode.startsWith("#x")) {
        return decodeCodePoint(Number.parseInt(normalizedCode.slice(2), 16));
      }
      if (normalizedCode.startsWith("#")) {
        return decodeCodePoint(Number.parseInt(normalizedCode.slice(1), 10));
      }

      return (
        {
          amp: "&",
          apos: "'",
          gt: ">",
          lt: "<",
          nbsp: " ",
          quot: '"',
        }[normalizedCode] ?? entity
      );
    },
  );
}

function decodeCodePoint(codePoint: number): string {
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return "";
  }
}
