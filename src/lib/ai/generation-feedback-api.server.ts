import {
  createGenerationFeedbackForUser,
  isGenerationFeedbackCategory,
} from "#/lib/generation-feedback.server";
import {
  authenticateApiRequest,
  readOpenAIJsonObjectBody,
} from "#/lib/openai-compatible";

type GenerationFeedbackBody = {
  category?: unknown;
  comment?: unknown;
  generation_id?: unknown;
};

export async function handleGenerationFeedbackRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return toOpenRouterFeedbackError(authResult);
  }

  if (!authResult.canManageKeys) {
    return openRouterFeedbackError(
      "Only management keys can submit generation feedback.",
      401,
    );
  }

  const parsed =
    await readOpenAIJsonObjectBody<GenerationFeedbackBody>(request);

  if (!parsed.ok) {
    return toOpenRouterFeedbackError(parsed.response);
  }

  const generationId =
    typeof parsed.body.generation_id === "string"
      ? parsed.body.generation_id.trim()
      : "";

  if (!generationId) {
    return openRouterFeedbackError(
      "generation_id must be a non-empty string.",
      400,
    );
  }

  if (!isGenerationFeedbackCategory(parsed.body.category)) {
    return openRouterFeedbackError(
      "category must be one of: api_error, billing, formatting, incoherence, incorrect_response, latency, other.",
      400,
    );
  }

  if (
    parsed.body.comment !== undefined &&
    typeof parsed.body.comment !== "string"
  ) {
    return openRouterFeedbackError(
      "comment must be a string.",
      400,
    );
  }

  const comment = parsed.body.comment?.trim() || null;

  if (comment && comment.length > 1000) {
    return openRouterFeedbackError(
      "comment must be at most 1000 characters.",
      400,
    );
  }

  const feedback = await createGenerationFeedbackForUser({
    apiKeyId: authResult.apiKeyId,
    category: parsed.body.category,
    comment,
    generationId,
    userId: authResult.userId,
  });

  if (!feedback) {
    return openRouterFeedbackError("Generation not found.", 404);
  }

  return Response.json({ data: { success: true } });
}

function openRouterFeedbackError(message: string, status: number) {
  return Response.json({ error: { code: status, message } }, { status });
}

async function toOpenRouterFeedbackError(response: Response) {
  let message = response.statusText || "Request failed.";

  try {
    const body = (await response.clone().json()) as {
      error?: { message?: unknown };
    };
    if (typeof body.error?.message === "string") {
      message = body.error.message;
    }
  } catch {
    // Preserve the status-derived fallback for non-JSON auth errors.
  }

  return openRouterFeedbackError(message, response.status);
}
