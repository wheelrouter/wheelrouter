import { describe, expect, it } from "vitest";

import {
  buildGatewayCliChatBalancePath,
  parseGatewayCliChatBalanceResponse,
} from "./gateway-cli-chat-balance";

describe("gateway CLI chat balance", () => {
  it("targets the authenticated read-only chat balance endpoint", () => {
    expect(buildGatewayCliChatBalancePath()).toBe("/api/chat/balance");
  });

  it("projects and freezes only the consistent balance fields", () => {
    const result = parseGatewayCliChatBalanceResponse({
      balance_micro_usd: 21_580_001,
      balance: 21.580001,
      account_user_id: "private-user",
      wallet_id: "private-wallet",
      internal: { rawError: "private-error" },
    });

    expect(result).toEqual({
      balance_micro_usd: 21_580_001,
      balance: 21.580001,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(result).not.toHaveProperty("account_user_id");
    expect(result).not.toHaveProperty("wallet_id");
    expect(result).not.toHaveProperty("internal");
  });

  it.each([
    [0, 0],
    [1, 0.000001],
    [5_000_000, 5],
  ])("accepts exact micro-USD conversion %s -> %s", (microUsd, usd) => {
    expect(
      parseGatewayCliChatBalanceResponse({
        balance_micro_usd: microUsd,
        balance: usd,
      }),
    ).toEqual({ balance_micro_usd: microUsd, balance: usd });
  });

  it.each([
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
  ])("rejects invalid micro-USD value %s", (value) => {
    expect(() =>
      parseGatewayCliChatBalanceResponse({
        balance_micro_usd: value,
        balance: 0,
      }),
    ).toThrow("Invalid chat balance response");
  });

  it.each([
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    "5",
    null,
  ])("rejects invalid USD balance %s", (value) => {
    expect(() =>
      parseGatewayCliChatBalanceResponse({
        balance_micro_usd: 5_000_000,
        balance: value,
      }),
    ).toThrow("Invalid chat balance response");
  });

  it("rejects balances that disagree at micro-USD precision", () => {
    for (const balance of [4.999999, 5.000001, 5.0000001]) {
      expect(() =>
        parseGatewayCliChatBalanceResponse({
          balance_micro_usd: 5_000_000,
          balance,
        }),
      ).toThrow("Invalid chat balance response");
    }
  });

  it.each([
    null,
    [],
    {},
    { balance_micro_usd: 1 },
    { balance: 0.000001 },
  ])("rejects an invalid response shape", (input) => {
    expect(() => parseGatewayCliChatBalanceResponse(input)).toThrowError(
      new TypeError("Invalid chat balance response"),
    );
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const target = { balance_micro_usd: 5_000_000, balance: 5 };
    const input = new Proxy(target, {
      getPrototypeOf() {
        trapCalls += 1;
        return Object.prototype;
      },
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
    });

    expect(() => parseGatewayCliChatBalanceResponse(input)).toThrow(
      "Invalid chat balance response",
    );
    expect(trapCalls).toBe(0);
  });

  it("rejects accessors without executing getters", () => {
    for (const key of ["balance", "extra", Symbol("hostile")]) {
      let getterCalls = 0;
      const input: Record<PropertyKey, unknown> = {
        balance_micro_usd: 5_000_000,
        balance: 5,
      };
      Object.defineProperty(input, key, {
        enumerable: true,
        get() {
          getterCalls += 1;
          return "private-value";
        },
      });

      expect(() => parseGatewayCliChatBalanceResponse(input)).toThrow(
        "Invalid chat balance response",
      );
      expect(getterCalls).toBe(0);
    }
  });
});
