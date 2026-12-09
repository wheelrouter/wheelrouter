import { authenticateInferenceApiRequest, openAIError } from "#/lib/openai-compatible";

type VideoGenerationRequestBody = {
  aspect_ratio?: unknown;
  callback_url?: unknown;
  duration?: unknown;
  frame_images?: unknown;
  generate_audio?: unknown;
  input_references?: unknown;
  model?: unknown;
  prompt?: unknown;
  provider?: unknown;
  resolution?: unknown;
  seed?: unknown;
  size?: unknown;
};

const ASPECT_RATIOS = new Set([
  "16:9",
  "9:16",
  "1:1",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
  "9:21",
]);
const RESOLUTIONS = new Set(["480p", "720p", "1080p", "1K", "2K", "4K"]);
const FRAME_TYPES = new Set(["first_frame", "last_frame"]);
const SIZE_PATTERN = /^\d{2,5}x\d{2,5}$/;

export async function handleVideoGenerationApiPost(request: Request) {
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const parsed = await readJsonObject(request);

  if (parsed instanceof Response) {
    return parsed;
  }

  const validation = validateVideoGenerationRequestBody(parsed);

  if (validation instanceof Response) {
    return validation;
  }

  return openAIError(
    "Video generation is part of the OpenRouter-compatible API surface, but this gateway has not certified a production video adapter, job store, pricing, and usage ledger yet.",
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
  );
}

export async function handleVideoJobGetRequest(
  request: Request,
  jobId: string,
) {
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const jobIdError = validateJobId(jobId);

  if (jobIdError) {
    return jobIdError;
  }

  return openAIError(
    "Video job lookup is part of the OpenRouter-compatible API surface, but this gateway has not certified video job storage yet.",
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
    "jobId",
  );
}

export async function handleVideoContentGetRequest(
  request: Request,
  jobId: string,
) {
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const jobIdError = validateJobId(jobId);

  if (jobIdError) {
    return jobIdError;
  }

  const index = new URL(request.url).searchParams.get("index");

  if (index !== null && !isNonNegativeIntegerString(index)) {
    return openAIError(
      "index must be a non-negative integer.",
      400,
      "invalid_index",
      "invalid_request_error",
      "index",
    );
  }

  return openAIError(
    "Video content streaming is part of the OpenRouter-compatible API surface, but this gateway has not certified video storage yet.",
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
    "jobId",
  );
}

export function validateVideoGenerationRequestBodyForTest(body: unknown) {
  return validateVideoGenerationRequestBody(body);
}

async function readJsonObject(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return openAIError("Request body must be valid JSON.", 400, "invalid_json");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return openAIError(
      "Request body must be a JSON object.",
      400,
      "invalid_body",
    );
  }

  return body as Record<string, unknown>;
}

function validateVideoGenerationRequestBody(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return openAIError(
      "Request body must be a JSON object.",
      400,
      "invalid_body",
    );
  }

  const input = body as VideoGenerationRequestBody;

  if (!isNonEmptyString(input.prompt)) {
    return fieldError("prompt is required.", "missing_prompt", "prompt");
  }

  if (!isNonEmptyString(input.model)) {
    return fieldError("model is required.", "missing_model", "model");
  }

  if (
    input.aspect_ratio !== undefined &&
    !isKnownString(input.aspect_ratio, ASPECT_RATIOS)
  ) {
    return fieldError(
      "aspect_ratio is not supported.",
      "invalid_aspect_ratio",
      "aspect_ratio",
    );
  }

  if (
    input.resolution !== undefined &&
    !isKnownString(input.resolution, RESOLUTIONS)
  ) {
    return fieldError(
      "resolution is not supported.",
      "invalid_resolution",
      "resolution",
    );
  }

  if (input.duration !== undefined && !isPositiveInteger(input.duration)) {
    return fieldError(
      "duration must be a positive integer.",
      "invalid_duration",
      "duration",
    );
  }

  if (input.seed !== undefined && !Number.isInteger(input.seed)) {
    return fieldError("seed must be an integer.", "invalid_seed", "seed");
  }

  if (
    input.generate_audio !== undefined &&
    typeof input.generate_audio !== "boolean"
  ) {
    return fieldError(
      "generate_audio must be a boolean.",
      "invalid_generate_audio",
      "generate_audio",
    );
  }

  if (
    input.size !== undefined &&
    (!isNonEmptyString(input.size) || !SIZE_PATTERN.test(input.size))
  ) {
    return fieldError(
      "size must use WIDTHxHEIGHT format.",
      "invalid_size",
      "size",
    );
  }

  if (input.callback_url !== undefined && !isHttpsUrl(input.callback_url)) {
    return fieldError(
      "callback_url must be an HTTPS URL.",
      "invalid_callback_url",
      "callback_url",
    );
  }

  const frameImagesError = validateImageArray(
    input.frame_images,
    "frame_images",
    {
      requireFrameType: true,
    },
  );

  if (frameImagesError) {
    return frameImagesError;
  }

  const referencesError = validateImageArray(
    input.input_references,
    "input_references",
  );

  if (referencesError) {
    return referencesError;
  }

  if (input.provider !== undefined && !isPlainObject(input.provider)) {
    return fieldError(
      "provider must be an object when provided.",
      "invalid_provider",
      "provider",
    );
  }

  return {
    aspect_ratio: input.aspect_ratio,
    callback_url: input.callback_url,
    duration: input.duration,
    frame_images: input.frame_images,
    generate_audio: input.generate_audio,
    input_references: input.input_references,
    model: input.model,
    prompt: input.prompt,
    provider: input.provider,
    resolution: input.resolution,
    seed: input.seed,
    size: input.size,
  };
}

function validateImageArray(
  value: unknown,
  param: string,
  options: { requireFrameType?: boolean } = {},
) {
  if (value === undefined) {
    return null;
  }

  if (!Array.isArray(value)) {
    return fieldError(`${param} must be an array.`, `invalid_${param}`, param);
  }

  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    const prefix = `${param}.${index}`;

    if (!isPlainObject(item)) {
      return fieldError(
        `${prefix} must be an object.`,
        `invalid_${param}_item`,
        prefix,
      );
    }

    if (item.type !== "image_url") {
      return fieldError(
        `${prefix}.type must be image_url.`,
        "invalid_image_type",
        `${prefix}.type`,
      );
    }

    if (
      !isPlainObject(item.image_url) ||
      !isNonEmptyString(item.image_url.url)
    ) {
      return fieldError(
        `${prefix}.image_url.url is required.`,
        "missing_image_url",
        `${prefix}.image_url.url`,
      );
    }

    if (
      options.requireFrameType &&
      !isKnownString(item.frame_type, FRAME_TYPES)
    ) {
      return fieldError(
        `${prefix}.frame_type must be first_frame or last_frame.`,
        "invalid_frame_type",
        `${prefix}.frame_type`,
      );
    }
  }

  return null;
}

function validateJobId(jobId: string) {
  if (!isNonEmptyString(jobId)) {
    return openAIError(
      "jobId is required.",
      400,
      "missing_job_id",
      "invalid_request_error",
      "jobId",
    );
  }

  return null;
}

function fieldError(message: string, code: string, param: string) {
  return openAIError(message, 400, code, "invalid_request_error", param);
}

function isKnownString(value: unknown, allowed: Set<string>): value is string {
  return typeof value === "string" && allowed.has(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isHttpsUrl(value: unknown) {
  if (!isNonEmptyString(value)) {
    return false;
  }

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isNonNegativeIntegerString(value: string) {
  return /^\d+$/.test(value);
}
