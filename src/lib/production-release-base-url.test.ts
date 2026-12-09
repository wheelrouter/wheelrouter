import { describe, expect, it } from "vitest";

import { validateProductionReleaseBaseUrl } from "./production-release-base-url";

describe("production release base URL", () => {
  it.each([
    ["https://gateway.example.com", "https://gateway.example.com"],
    ["https://gateway.example.com/", "https://gateway.example.com"],
    ["HTTPS://GATEWAY.EXAMPLE.COM:443", "https://gateway.example.com"],
    ["https://xn--bcher-kva.example", "https://xn--bcher-kva.example"],
  ])("accepts the canonical HTTPS origin %s", (input, origin) => {
    const result = validateProductionReleaseBaseUrl(input);

    expect(result).toEqual({ ok: true, origin });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it.each([
    ["", "invalid_input"],
    [" https://gateway.example.com", "not_trimmed"],
    ["https://gateway.example.com\n", "not_trimmed"],
    ["not a URL", "invalid_url"],
    ["http://gateway.example.com", "https_required"],
    ["ftp://gateway.example.com", "https_required"],
    ["https://user@gateway.example.com", "credentials_not_allowed"],
    ["https://:secret@gateway.example.com", "credentials_not_allowed"],
    ["https://@gateway.example.com", "credentials_not_allowed"],
    ["https://gateway.example.com/smoke", "path_not_allowed"],
    ["https://gateway.example.com//", "path_not_allowed"],
    ["https://gateway.example.com/./", "path_not_allowed"],
    ["https://gateway.example.com/%2e", "path_not_allowed"],
    ["https://gateway.example.com?", "query_not_allowed"],
    ["https://gateway.example.com?probe=1", "query_not_allowed"],
    ["https://gateway.example.com#", "fragment_not_allowed"],
    ["https://gateway.example.com#smoke", "fragment_not_allowed"],
    ["https://gateway.example.com:8443", "port_not_allowed"],
    ["https://gateway.example.com:", "port_not_allowed"],
    ["https://gateway.example.com:0443", "port_not_allowed"],
    ["https://localhost", "public_dns_hostname_required"],
    ["https://api.localhost", "public_dns_hostname_required"],
    ["https://gateway", "public_dns_hostname_required"],
    ["https://gateway.example.com.", "public_dns_hostname_required"],
    ["https://127.0.0.1", "public_dns_hostname_required"],
    ["https://127.1", "public_dns_hostname_required"],
    ["https://[2001:db8::1]", "public_dns_hostname_required"],
    ["https://-gateway.example.com", "public_dns_hostname_required"],
    ["https://gateway-.example.com", "public_dns_hostname_required"],
    ["https://gateway..example.com", "public_dns_hostname_required"],
  ])("rejects unsafe input %s without echoing it", (input, code) => {
    const result = validateProductionReleaseBaseUrl(input);

    expect(result).toEqual({ ok: false, code });
    expect(Object.isFrozen(result)).toBe(true);
    if (input !== "") expect(JSON.stringify(result)).not.toContain(input);
  });

  it("rejects non-primitive strings without invoking accessors or proxies", () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, "toString", {
      get() {
        reads += 1;
        return () => "https://gateway.example.com";
      },
    });
    const proxy = new Proxy(
      {},
      {
        get() {
          reads += 1;
          return "https://gateway.example.com";
        },
      },
    );

    for (const input of [
      new String("https://gateway.example.com"),
      accessor,
      proxy,
    ]) {
      const result = validateProductionReleaseBaseUrl(input);
      expect(result).toEqual({ ok: false, code: "invalid_input" });
      expect(Object.isFrozen(result)).toBe(true);
    }
    expect(reads).toBe(0);
  });
});
