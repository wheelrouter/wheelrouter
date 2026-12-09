import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const dashboardSource = readFileSync(
  new URL("./dashboard.tsx", import.meta.url),
  "utf8",
);
const i18nSource = readFileSync(
  new URL("../lib/i18n.tsx", import.meta.url),
  "utf8",
);

describe("Dashboard API key lifecycle controls", () => {
  it("localizes API key detail labels instead of embedding English copy", () => {
    const detailPanel = dashboardSource.slice(
      dashboardSource.indexOf('<div className="kd-cols">'),
      dashboardSource.indexOf("{/* Danger zone */}"),
    );

    for (const key of [
      "keysNameLabel",
      "keysCreditLimitLabel",
      "keysCreditLimitPlaceholder",
      "keysResetLimitLabel",
      "keysUsageTitle",
      "keysUsageTotal",
      "keysColumnLastUsed",
      "keysNeverUsed",
      "keysMetadataTitle",
      "keysCreatedLabel",
      "keysSpendTitle",
    ]) {
      expect(detailPanel).toContain(`"dashboard.${key}"`);
    }

    for (const hardCodedLabel of [
      ">Name<",
      ">Credit limit<",
      ">Reset limit<",
      ">Usage<",
      ">Last Used<",
      ">Never<",
      ">Metadata<",
      ">Created<",
      ">Spend<",
    ]) {
      expect(detailPanel).not.toContain(hardCodedLabel);
    }
  });

  it("does not imply that an expired key can be restored", () => {
    expect(dashboardSource).toContain('data-api-key-expired-recovery="true"');
    expect(dashboardSource).toContain('t("dashboard.keysExpiredCreateAction")');
    expect(i18nSource).toContain(
      "This key can no longer authenticate and cannot be re-enabled.",
    );
    expect(i18nSource).toContain("此密钥已无法认证且不能重新启用。");
  });

  it("requires explicit confirmation before irreversible revocation", () => {
    const revokeHandler = dashboardSource.slice(
      dashboardSource.indexOf("async function onRevokeKey"),
      dashboardSource.indexOf("async function onSaveKeyControls"),
    );

    expect(revokeHandler).toContain(
      'window.confirm(t("dashboard.keysRevokeConfirm"))',
    );
    expect(revokeHandler.indexOf("window.confirm")).toBeLessThan(
      revokeHandler.indexOf('method: "DELETE"'),
    );
    expect(i18nSource).toContain("This cannot be undone");
    expect(i18nSource).toContain("此操作不可撤销");
  });
});
