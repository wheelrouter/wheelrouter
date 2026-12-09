export type ApiKeyLifecycleKind = "active" | "disabled" | "expired";

type ApiKeyLifecycleInput = {
  disabledAt: Date | string | null;
  expiresAt: Date | string | null;
};

export function getApiKeyLifecycleKind(
  key: ApiKeyLifecycleInput,
  now = Date.now(),
): ApiKeyLifecycleKind {
  if (key.disabledAt) {
    return "disabled";
  }

  if (key.expiresAt && new Date(key.expiresAt).getTime() <= now) {
    return "expired";
  }

  return "active";
}
