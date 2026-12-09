import { authenticateApiRequest } from "#/lib/openai-compatible";

export async function handleActivitySummaryRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const url = new URL(request.url);
  const { listActivitySummaryForApiKey } = await import("#/lib/usage.server");

  return Response.json(
    await listActivitySummaryForApiKey({
      apiKeyId: authResult.apiKeyId,
      date: url.searchParams.get("date"),
      endpoint: url.searchParams.get("endpoint"),
      limit: readNumber(url.searchParams.get("limit")),
      page: readNumber(url.searchParams.get("page")),
      userId: authResult.userId,
    }),
  );
}

function readNumber(input: string | null) {
  if (!input) {
    return undefined;
  }

  const value = Number(input);
  return Number.isFinite(value) ? value : undefined;
}
