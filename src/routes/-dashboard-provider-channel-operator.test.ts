import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboardSource = readFileSync(
  new URL("./dashboard.tsx", import.meta.url),
  "utf8",
);

describe("Dashboard provider channel operator contract", () => {
  it("mounts the credential-free controller in the Providers section", () => {
    const providersSection = dashboardSource.slice(
      dashboardSource.indexOf('activeSection === "providers"'),
      dashboardSource.indexOf('activeSection === "byok"'),
    );

    expect(providersSection).toContain(
      'data-dashboard-provider-channel-operator="true"',
    );
    expect(providersSection).toContain("<ProviderChannelOperatorController");
    expect(providersSection).not.toMatch(/managementCredential\s*=/);
    expect(providersSection).not.toMatch(/<input[^>]*(credential|management)/i);
  });

  it("localizes the management-key access boundary without collecting a key", () => {
    const i18nSource = readFileSync(
      new URL("../lib/i18n.tsx", import.meta.url),
      "utf8",
    );

    expect(dashboardSource).toContain(
      't("dashboard.providerChannelOperatorAccessNote")',
    );
    expect(i18nSource.match(/"dashboard\.providerChannelOperatorAccessNote"/g))
      .toHaveLength(2);
    expect(i18nSource).toContain("Access requires an active management key");
    expect(i18nSource).toContain("访问需要此账号拥有有效的管理密钥");
  });
});
