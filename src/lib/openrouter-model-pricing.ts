export type OpenRouterPricingLocale = "en" | "zh-CN";

export type OpenRouterKnownPriceUnit =
  | "hour"
  | "image"
  | "million_characters"
  | "million_tokens"
  | "request"
  | "search";

export type OpenRouterPriceUnit =
  | OpenRouterKnownPriceUnit
  | "official_unit_unpublished";

export type OpenRouterModelPriceInput = {
  key: string;
  locale?: OpenRouterPricingLocale;
  modelId?: string;
  outputModalities: ReadonlyArray<string>;
  value: unknown;
};

export type OpenRouterPublishedModelPriceInput = {
  billable: unknown;
  costUsd: unknown;
  locale?: OpenRouterPricingLocale;
  unit: unknown;
};

export type OpenRouterModelPrice =
  | {
      amountUsd: number;
      display: string;
      rawRate: string;
      status: "free" | "priced";
      unit: OpenRouterKnownPriceUnit;
    }
  | {
      amountUsd: number;
      display: string;
      rawRate: string;
      status: "unit_not_published";
      unit: "official_unit_unpublished";
    }
  | {
      display: string;
      rawRate: string;
      status: "rate_not_published";
      unit: null;
    }
  | {
      display: string;
      rawRate: string;
      status: "not_applicable";
      unit: null;
    }
  | {
      display: string;
      rawRate: null;
      status: "invalid";
      unit: null;
    };

export type OpenRouterPublishedModelPrice =
  | {
      amountUsd: number;
      billable: string;
      display: string;
      rawRate: string;
      rawUnit: string;
      status: "free" | "priced";
      unit: string;
    }
  | {
      display: string;
      rawRate: string | null;
      rawUnit: string | null;
      status: "invalid";
      unit: null;
    };

export type OpenRouterModelPricingRow = (
  | OpenRouterModelPrice
  | OpenRouterPublishedModelPrice
) & {
  key: string;
};

const PRICE_FIELD_LABELS = {
  en: {
    audio: "Audio input",
    completion: "Output",
    image: "Image input",
    image_output: "Image output",
    input_audio: "Audio input",
    input_audio_cache: "Audio cache read",
    input_cache_read: "Cache read",
    input_cache_write: "Cache write",
    input_cache_write_1h: "Cache write (1h)",
    internal_reasoning: "Reasoning",
    output_audio: "Audio output",
    output_image: "Image output",
    prompt: "Input",
    request: "Request",
    web_search: "Web search",
  },
  "zh-CN": {
    audio: "音频输入",
    completion: "输出",
    image: "图片输入",
    image_output: "图片输出",
    input_audio: "音频输入",
    input_audio_cache: "音频缓存读取",
    input_cache_read: "缓存读取",
    input_cache_write: "缓存写入",
    input_cache_write_1h: "缓存写入（1 小时）",
    internal_reasoning: "推理",
    output_audio: "音频输出",
    output_image: "图片输出",
    prompt: "输入",
    request: "请求",
    web_search: "网络搜索",
  },
} as const;

const TOKEN_RATE_KEYS = new Set([
  "completion",
  "input_cache_read",
  "input_cache_write",
  "input_cache_write_1h",
  "internal_reasoning",
  "prompt",
]);

const TOKEN_OUTPUT_MODALITIES = new Set(["embeddings", "image", "text"]);
const VERIFIED_CHARACTER_PRICED_MODEL_IDS = new Set([
  "deepgram/aura-2",
  "minimax/speech-2.8-hd",
  "minimax/speech-2.8-turbo",
]);
const UNPUBLISHED_ZERO_OUTPUT_MODALITIES = new Set([
  "audio",
  "image",
  "rerank",
  "video",
]);
const UNIT_NOT_PUBLISHED_LABEL = {
  en: "official unit (unit not published)",
  "zh-CN": "官方单位（单位未公布）",
} as const;
const RATE_NOT_PUBLISHED_LABEL = {
  en: "Rate not published",
  "zh-CN": "费率未公布",
} as const;

export function formatOpenRouterModelPrice(
  input: OpenRouterModelPriceInput,
): OpenRouterModelPrice {
  const locale = input.locale ?? "en";
  const rate = readOfficialRate(input.value);
  if (!rate) {
    return {
      display: "—",
      rawRate: null,
      status: "invalid",
      unit: null,
    };
  }

  const key = input.key.trim().toLowerCase();
  const outputModalities = normalizeModalities(input.outputModalities);

  if (
    rate.amount === 0 &&
    ((outputModalities.size === 1 &&
      outputModalities.has("embeddings") &&
      key === "completion") ||
      (outputModalities.size === 1 &&
        outputModalities.has("speech") &&
        key === "completion") ||
      (outputModalities.size === 1 &&
        outputModalities.has("transcription") &&
        key === "completion"))
  ) {
    return {
      display: locale === "zh-CN" ? "不适用" : "Not applicable",
      rawRate: rate.raw,
      status: "not_applicable",
      unit: null,
    };
  }

  if (key === "request") {
    return formatKnownUnit(rate, "request", locale);
  }
  if (key === "web_search") {
    return formatKnownUnit(rate, "search", locale);
  }
  if (key === "image") {
    return formatKnownUnit(rate, "image", locale);
  }

  // Published on the model page, checked 2026-09-15; the rate remains API data.
  // https://openrouter.ai/meta/muse-voice-transcribe-1.0
  if (
    key === "prompt" &&
    outputModalities.has("transcription") &&
    input.modelId === "meta/muse-voice-transcribe-1.0"
  ) {
    return formatKnownUnit(rate, "hour", locale);
  }

  if (
    key === "prompt" &&
    outputModalities.size === 1 &&
    outputModalities.has("speech") &&
    VERIFIED_CHARACTER_PRICED_MODEL_IDS.has(
      input.modelId?.trim().toLowerCase() ?? "",
    )
  ) {
    return formatKnownUnit(rate, "million_characters", locale);
  }

  if (
    rate.amount === 0 &&
    (key === "prompt" || key === "completion") &&
    outputModalities.size > 0 &&
    Array.from(outputModalities).every((modality) =>
      UNPUBLISHED_ZERO_OUTPUT_MODALITIES.has(modality),
    )
  ) {
    return {
      display: RATE_NOT_PUBLISHED_LABEL[locale],
      rawRate: rate.raw,
      status: "rate_not_published",
      unit: null,
    };
  }

  if (
    TOKEN_RATE_KEYS.has(key) &&
    outputModalities.size > 0 &&
    Array.from(outputModalities).every((modality) =>
      TOKEN_OUTPUT_MODALITIES.has(modality),
    )
  ) {
    return formatKnownUnit(rate, "million_tokens", locale);
  }

  return {
    amountUsd: rate.amount,
    display: `$${rate.raw} / ${UNIT_NOT_PUBLISHED_LABEL[locale]}`,
    rawRate: rate.raw,
    status: "unit_not_published",
    unit: "official_unit_unpublished",
  };
}

export function formatOpenRouterPublishedModelPrice(
  input: OpenRouterPublishedModelPriceInput,
): OpenRouterPublishedModelPrice {
  const locale = input.locale ?? "en";
  const rate = readOfficialRate(input.costUsd);
  const rawUnit = readRawString(input.unit);
  const billable = readRawString(input.billable);

  if (!rate || !rawUnit || !billable) {
    return {
      display: "—",
      rawRate: rate?.raw ?? readRawString(input.costUsd),
      rawUnit,
      status: "invalid",
      unit: null,
    };
  }

  const displayUnit = publishedUnitLabel(rawUnit, locale);
  return {
    amountUsd: rate.amount,
    billable,
    display:
      rate.amount === 0
        ? locale === "zh-CN"
          ? "免费"
          : "Free"
        : `$${formatUsd(rate.amount, locale)} / ${displayUnit}`,
    rawRate: rate.raw,
    rawUnit,
    status: rate.amount === 0 ? "free" : "priced",
    unit: rawUnit,
  };
}

export function formatOpenRouterModelPricing(input: {
  locale?: OpenRouterPricingLocale;
  modelId?: string;
  outputModalities: ReadonlyArray<string>;
  pricing: Readonly<Record<string, unknown>>;
  publishedUnitPricing?: ReadonlyArray<
    Omit<OpenRouterPublishedModelPriceInput, "locale">
  >;
}): Array<OpenRouterModelPricingRow> {
  const publishedRows = (input.publishedUnitPricing ?? [])
    .map((price) => ({
      key: readRawString(price.billable) ?? "published_rate",
      ...formatOpenRouterPublishedModelPrice({
        ...price,
        locale: input.locale,
      }),
    }))
    .filter((price) => price.status !== "invalid");

  if (publishedRows.length > 0) {
    return publishedRows;
  }

  return Object.entries(input.pricing).map(([key, value]) => ({
    key,
    ...formatOpenRouterModelPrice({
      key,
      locale: input.locale,
      modelId: input.modelId,
      outputModalities: input.outputModalities,
      value,
    }),
  }));
}

export function getOpenRouterModelPricingFieldLabel(
  key: string,
  locale: OpenRouterPricingLocale = "en",
): string {
  const normalizedKey = key.trim().toLowerCase();
  const knownLabel =
    PRICE_FIELD_LABELS[locale][
      normalizedKey as keyof (typeof PRICE_FIELD_LABELS)[typeof locale]
    ];
  if (knownLabel) return knownLabel;

  const words = normalizedKey
    .split(/[_\s-]+/)
    .map((word) => word.trim())
    .filter(Boolean);
  if (words.length === 0) {
    return locale === "zh-CN" ? "其他费率" : "Other rate";
  }

  const humanized = words.join(" ");
  return locale === "zh-CN"
    ? humanized
    : humanized.charAt(0).toUpperCase() + humanized.slice(1);
}

function formatKnownUnit(
  rate: OfficialRate,
  unit: OpenRouterKnownPriceUnit,
  locale: OpenRouterPricingLocale,
): OpenRouterModelPrice {
  const amountUsd =
    unit === "million_characters" || unit === "million_tokens"
      ? rate.amount * 1_000_000
      : rate.amount;

  if (amountUsd === 0) {
    return {
      amountUsd,
      display: locale === "zh-CN" ? "免费" : "Free",
      rawRate: rate.raw,
      status: "free",
      unit,
    };
  }

  return {
    amountUsd,
    display: `$${formatUsd(amountUsd, locale)} / ${knownUnitLabel(unit, locale)}`,
    rawRate: rate.raw,
    status: "priced",
    unit,
  };
}

function knownUnitLabel(
  unit: OpenRouterKnownPriceUnit,
  locale: OpenRouterPricingLocale,
) {
  const labels = {
    en: {
      hour: "hour",
      image: "image",
      million_characters: "M characters",
      million_tokens: "M tokens",
      request: "request",
      search: "search",
    },
    "zh-CN": {
      hour: "小时",
      image: "张图片",
      million_characters: "百万字符",
      million_tokens: "百万 token",
      request: "次请求",
      search: "次搜索",
    },
  } as const;

  return labels[locale][unit];
}

function publishedUnitLabel(
  unit: string,
  locale: OpenRouterPricingLocale,
): string {
  if (unit === "million_characters") {
    return knownUnitLabel("million_characters", locale);
  }
  if (unit === "million_tokens") {
    return knownUnitLabel("million_tokens", locale);
  }
  if (locale === "zh-CN") {
    const labels: Record<string, string> = {
      character: "字符",
      hour: "小时",
      image: "张图片",
      megapixel: "百万像素",
      minute: "分钟",
      second: "秒",
    };
    return labels[unit] ?? unit;
  }
  return unit.replaceAll("_", " ");
}

function formatUsd(value: number, locale: OpenRouterPricingLocale) {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 12,
    useGrouping: true,
  }).format(value);
}

function normalizeModalities(modalities: ReadonlyArray<string>) {
  return new Set(
    modalities.map((modality) => modality.trim().toLowerCase()).filter(Boolean),
  );
}

function readRawString(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

type OfficialRate = {
  amount: number;
  raw: string;
};

function readOfficialRate(value: unknown): OfficialRate | null {
  const raw =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number"
        ? String(value)
        : "";
  if (!raw) return null;

  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0) return null;

  return { amount, raw };
}
