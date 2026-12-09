import { describe, expect, it } from "vitest";

import {
  GatewayCliObservabilityDeleteArgumentsError,
  buildGatewayCliObservabilityDeletePath,
  buildGatewayCliObservabilityDeleteRequestInit,
  parseGatewayCliObservabilityDeleteArguments,
  parseGatewayCliObservabilityDeleteResponse,
} from "./gateway-cli-observability-delete";

const DESTINATION_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("gateway CLI observability delete helper", () => {
  it("parses only the fixed, explicitly confirmed argument sequence", () => {
    const result = parseGatewayCliObservabilityDeleteArguments([
      "--id",
      DESTINATION_ID,
      "--confirm",
      DESTINATION_ID,
    ]);

    expect(result).toEqual({ confirm: DESTINATION_ID, id: DESTINATION_ID });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it.each([
    [],
    ["--id", DESTINATION_ID],
    ["--confirm", DESTINATION_ID, "--id", DESTINATION_ID],
    ["--id", DESTINATION_ID, "--confirm", `${DESTINATION_ID}0`],
    ["--id", "destination-1", "--confirm", "destination-1"],
    ["--id", DESTINATION_ID, "--confirm", DESTINATION_ID, "extra"],
  ].map((tokens) => [tokens] as const))("rejects malformed arguments %#", (tokens) => {
    expect(() => parseGatewayCliObservabilityDeleteArguments(tokens)).toThrow(
      GatewayCliObservabilityDeleteArgumentsError,
    );
  });

  it("rejects accessor, symbol, sparse, extra-property, and proxy token arrays", () => {
    const accessorTokens = ["--id", DESTINATION_ID, "--confirm", DESTINATION_ID];
    Object.defineProperty(accessorTokens, "1", { get: () => DESTINATION_ID });
    const symbolTokens = ["--id", DESTINATION_ID, "--confirm", DESTINATION_ID];
    Object.defineProperty(symbolTokens, Symbol("secret"), { value: "hidden" });
    const extraTokens = ["--id", DESTINATION_ID, "--confirm", DESTINATION_ID];
    Object.defineProperty(extraTokens, "extra", { value: true });
    const sparseTokens = new Array(4);

    for (const input of [
      accessorTokens,
      symbolTokens,
      extraTokens,
      sparseTokens,
      new Proxy(["--id", DESTINATION_ID, "--confirm", DESTINATION_ID], {}),
    ]) {
      expect(() => parseGatewayCliObservabilityDeleteArguments(input)).toThrow(
        GatewayCliObservabilityDeleteArgumentsError,
      );
    }
  });

  it("builds the encoded destination path and a minimal frozen DELETE init", () => {
    const arguments_ = Object.freeze({
      confirm: DESTINATION_ID,
      id: DESTINATION_ID,
    });
    const init = buildGatewayCliObservabilityDeleteRequestInit();

    expect(buildGatewayCliObservabilityDeletePath(arguments_)).toBe(
      `/observability/destinations/${encodeURIComponent(DESTINATION_ID)}`,
    );
    expect(init).toEqual({ method: "DELETE" });
    expect(Object.isFrozen(init)).toBe(true);
    expect(Object.keys(init)).toEqual(["method"]);
  });

  it("rejects forged argument objects before path or response handling", () => {
    const accessor = Object.defineProperty({}, "id", {
      enumerable: true,
      get: () => DESTINATION_ID,
    });
    const proxy = new Proxy({ confirm: DESTINATION_ID, id: DESTINATION_ID }, {});
    const mismatch = { confirm: "223e4567-e89b-12d3-a456-426614174000", id: DESTINATION_ID };
    const extra = { confirm: DESTINATION_ID, id: DESTINATION_ID, url: "secret" };

    for (const input of [accessor, proxy, mismatch, extra]) {
      expect(() =>
        buildGatewayCliObservabilityDeletePath(
          input as { confirm: string; id: string },
        ),
      ).toThrow(GatewayCliObservabilityDeleteArgumentsError);
    }
  });

  it("parses only the minimal success body into a frozen safe receipt", () => {
    const arguments_ = { confirm: DESTINATION_ID, id: DESTINATION_ID };
    const receipt = parseGatewayCliObservabilityDeleteResponse(
      { deleted: true },
      arguments_,
    );

    expect(receipt).toEqual({
      deleted: true,
      id: DESTINATION_ID,
      object: "observability_destination_delete",
    });
    expect(Object.isFrozen(receipt)).toBe(true);
    expect(Object.keys(receipt)).toEqual(["deleted", "id", "object"]);
  });

  it.each([
    null,
    {},
    { deleted: false },
    { deleted: true, id: DESTINATION_ID },
    { deleted: true, url: "https://secret.example" },
    Object.create({ deleted: true }),
  ])("rejects malformed or expansive success bodies %#", (response) => {
    expect(() =>
      parseGatewayCliObservabilityDeleteResponse(response, {
        confirm: DESTINATION_ID,
        id: DESTINATION_ID,
      }),
    ).toThrow(new TypeError("Invalid observability-delete response."));
  });

  it("rejects accessor, symbol, and proxy responses without invoking accessors", () => {
    const getter = () => {
      throw new Error("must not run");
    };
    const accessor = Object.defineProperty({}, "deleted", {
      enumerable: true,
      get: getter,
    });
    const symbol = { deleted: true };
    Object.defineProperty(symbol, Symbol("secret"), { value: "hidden" });

    for (const response of [accessor, symbol, new Proxy({ deleted: true }, {})]) {
      expect(() =>
        parseGatewayCliObservabilityDeleteResponse(response, {
          confirm: DESTINATION_ID,
          id: DESTINATION_ID,
        }),
      ).toThrow(new TypeError("Invalid observability-delete response."));
    }
  });
});
