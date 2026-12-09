import { authenticateInferenceApiRequest, openAIError } from "#/lib/openai-compatible";

type SpeechRequestBody = {
  input?: unknown;
  model?: unknown;
  provider?: unknown;
  response_format?: unknown;
  speed?: unknown;
  voice?: unknown;
};

type TranscriptionRequestBody = {
  input_audio?: unknown;
  language?: unknown;
  model?: unknown;
  provider?: unknown;
  temperature?: unknown;
};

const SUPPORTED_SPEECH_FORMATS = new Set(["mp3", "pcm"]);

export async function handleAudioSpeechApiPost(request: Request) {
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const parsed = await readJsonObject(request);

  if (parsed instanceof Response) {
    return parsed;
  }

  const validation = validateSpeechRequestBody(parsed);

  if (validation instanceof Response) {
    return validation;
  }

  return openAIError(
    "Audio speech is part of the OpenRouter-compatible API surface, but this gateway has not certified a production TTS adapter, pricing, and usage ledger yet.",
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
  );
}

export async function handleAudioTranscriptionsApiPost(request: Request) {
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const parsed = await readJsonObject(request);

  if (parsed instanceof Response) {
    return parsed;
  }

  const validation = validateTranscriptionRequestBody(parsed);

  if (validation instanceof Response) {
    return validation;
  }

  return openAIError(
    "Audio transcription is part of the OpenRouter-compatible API surface, but this gateway has not certified a production STT adapter, pricing, and usage ledger yet.",
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
  );
}

export function validateSpeechRequestBodyForTest(body: unknown) {
  return validateSpeechRequestBody(body);
}

export function validateTranscriptionRequestBodyForTest(body: unknown) {
  return validateTranscriptionRequestBody(body);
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

function validateSpeechRequestBody(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return openAIError(
      "Request body must be a JSON object.",
      400,
      "invalid_body",
    );
  }

  const input = body as SpeechRequestBody;

  if (!isNonEmptyString(input.model)) {
    return fieldError("model is required.", "missing_model", "model");
  }

  if (!isNonEmptyString(input.input)) {
    return fieldError("input is required.", "missing_input", "input");
  }

  if (!isNonEmptyString(input.voice)) {
    return fieldError("voice is required.", "missing_voice", "voice");
  }

  if (
    input.response_format !== undefined &&
    (!isNonEmptyString(input.response_format) ||
      !SUPPORTED_SPEECH_FORMATS.has(input.response_format))
  ) {
    return fieldError(
      "response_format must be one of: mp3, pcm.",
      "invalid_response_format",
      "response_format",
    );
  }

  if (input.speed !== undefined && !isPositiveFiniteNumber(input.speed)) {
    return fieldError(
      "speed must be a positive number.",
      "invalid_speed",
      "speed",
    );
  }

  if (input.provider !== undefined && !isPlainObject(input.provider)) {
    return fieldError(
      "provider must be an object when provided.",
      "invalid_provider",
      "provider",
    );
  }

  return {
    input: input.input,
    model: input.model,
    provider: input.provider,
    response_format: input.response_format,
    speed: input.speed,
    voice: input.voice,
  };
}

function validateTranscriptionRequestBody(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return openAIError(
      "Request body must be a JSON object.",
      400,
      "invalid_body",
    );
  }

  const input = body as TranscriptionRequestBody;

  if (!isNonEmptyString(input.model)) {
    return fieldError("model is required.", "missing_model", "model");
  }

  if (!isPlainObject(input.input_audio)) {
    return fieldError(
      "input_audio is required and must be an object.",
      "invalid_input_audio",
      "input_audio",
    );
  }

  if (!isNonEmptyString(input.input_audio.data)) {
    return fieldError(
      "input_audio.data is required.",
      "missing_input_audio_data",
      "input_audio.data",
    );
  }

  if (!isNonEmptyString(input.input_audio.format)) {
    return fieldError(
      "input_audio.format is required.",
      "missing_input_audio_format",
      "input_audio.format",
    );
  }

  if (input.language !== undefined && !isNonEmptyString(input.language)) {
    return fieldError(
      "language must be a non-empty string.",
      "invalid_language",
      "language",
    );
  }

  if (
    input.temperature !== undefined &&
    (typeof input.temperature !== "number" ||
      !Number.isFinite(input.temperature) ||
      input.temperature < 0 ||
      input.temperature > 2)
  ) {
    return fieldError(
      "temperature must be a number between 0 and 2.",
      "invalid_temperature",
      "temperature",
    );
  }

  if (input.provider !== undefined && !isPlainObject(input.provider)) {
    return fieldError(
      "provider must be an object when provided.",
      "invalid_provider",
      "provider",
    );
  }

  return {
    input_audio: input.input_audio,
    language: input.language,
    model: input.model,
    provider: input.provider,
    temperature: input.temperature,
  };
}

function fieldError(message: string, code: string, param: string) {
  return openAIError(message, 400, code, "invalid_request_error", param);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
