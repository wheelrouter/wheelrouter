import { resolvePublicAppUrl } from "./public-app-url";

/** Local host aliases get separate auth instances so callbacks and cookies stay on one origin. */
export function createAuthOriginResolver(env: NodeJS.ProcessEnv = process.env) {
  const canonical = resolvePublicAppUrl(env);
  const url = new URL(canonical);
  const origins = new Set([canonical]);
  if (
    env.NODE_ENV === "development" &&
    env.RENDER !== "true" &&
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    for (const hostname of ["localhost", "127.0.0.1", "[::1]"]) {
      const alias = new URL(canonical);
      alias.hostname = hostname;
      origins.add(alias.origin);
    }
  }
  return (request: Request): string => {
    const origin = new URL(request.url).origin;
    return origins.has(origin) ? origin : canonical;
  };
}
