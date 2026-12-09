export type ProductionReleaseBaseUrlErrorCode =
  | "invalid_input"
  | "not_trimmed"
  | "invalid_url"
  | "https_required"
  | "credentials_not_allowed"
  | "path_not_allowed"
  | "query_not_allowed"
  | "fragment_not_allowed"
  | "port_not_allowed"
  | "public_dns_hostname_required";

export type ProductionReleaseBaseUrlResult =
  | Readonly<{ ok: true; origin: string }>
  | Readonly<{ ok: false; code: ProductionReleaseBaseUrlErrorCode }>;

const failure = (
  code: ProductionReleaseBaseUrlErrorCode,
): ProductionReleaseBaseUrlResult => Object.freeze({ ok: false, code });

export function validateProductionReleaseBaseUrl(
  input: unknown,
): ProductionReleaseBaseUrlResult {
  if (typeof input !== "string" || input.length === 0) {
    return failure("invalid_input");
  }
  if (input.trim() !== input) return failure("not_trimmed");

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return failure("invalid_url");
  }

  if (url.protocol !== "https:") return failure("https_required");
  if (
    url.username !== "" ||
    url.password !== "" ||
    hasAuthorityUserInfo(input)
  ) {
    return failure("credentials_not_allowed");
  }
  const authority = readAuthority(input);
  if (authority === null) return failure("invalid_url");
  if (url.pathname !== "/" || !hasOnlyRootPath(input, authority)) {
    return failure("path_not_allowed");
  }
  if (hasQuery(input)) return failure("query_not_allowed");
  if (hasFragment(input)) return failure("fragment_not_allowed");
  if (authority.startsWith("[")) {
    return failure("public_dns_hostname_required");
  }
  const hostnameText = readHostnameText(authority);
  if (hostnameText === null) return failure("port_not_allowed");
  if (!isPublicDnsHostname(url.hostname, hostnameText)) {
    return failure("public_dns_hostname_required");
  }

  return Object.freeze({ ok: true, origin: url.origin });
}

function readAuthority(input: string): string | null {
  const schemeEnd = input.indexOf("://");
  if (schemeEnd === -1) return null;
  const authorityStart = schemeEnd + 3;
  const suffix = input.slice(authorityStart);
  const relativeEnd = suffix.search(/[/?#]/u);
  return suffix.slice(0, relativeEnd === -1 ? undefined : relativeEnd);
}

function readHostnameText(authority: string): string | null {
  if (authority.includes("@") || authority.startsWith("[")) return null;

  const colon = authority.lastIndexOf(":");
  if (colon === -1) return authority;
  if (authority.slice(colon) !== ":443") return null;

  const hostname = authority.slice(0, colon);
  return hostname.includes(":") ? null : hostname;
}

function hasOnlyRootPath(input: string, authority: string): boolean {
  const authorityStart = input.indexOf("://") + 3;
  const suffix = input.slice(authorityStart + authority.length);
  const pathEnd = suffix.search(/[?#]/u);
  const path = suffix.slice(0, pathEnd === -1 ? undefined : pathEnd);
  return path === "" || path === "/";
}

function hasAuthorityUserInfo(input: string): boolean {
  const authority = readAuthority(input);
  return authority?.includes("@") ?? false;
}

function hasQuery(input: string): boolean {
  const fragment = input.indexOf("#");
  const query = input.indexOf("?");
  return query !== -1 && (fragment === -1 || query < fragment);
}

function hasFragment(input: string): boolean {
  return input.includes("#");
}

function isPublicDnsHostname(
  hostname: string,
  originalHostname: string,
): boolean {
  const normalized = hostname.toLowerCase();
  const originalNormalized = originalHostname.toLowerCase();

  if (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".") ||
    originalNormalized.endsWith(".") ||
    normalized.startsWith("[") ||
    !normalized.includes(".") ||
    normalized.length > 253 ||
    isIpv4Address(normalized)
  ) {
    return false;
  }

  return normalized
    .split(".")
    .every(
      (label) =>
        label.length >= 1 &&
        label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(label),
    );
}

function isIpv4Address(hostname: string): boolean {
  const labels = hostname.split(".");
  return (
    labels.length === 4 &&
    labels.every(
      (label) =>
        /^\d{1,3}$/u.test(label) && Number(label) >= 0 && Number(label) <= 255,
    )
  );
}
