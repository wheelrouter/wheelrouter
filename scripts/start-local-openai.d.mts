export function buildLocalOpenAIEnvironment(
  source: Readonly<Record<string, string | undefined>>,
  sessionConfig: Readonly<Record<string, string | undefined>>,
  inherited?: Readonly<Record<string, string | undefined>>,
  port?: string,
): Record<string, string | undefined>
