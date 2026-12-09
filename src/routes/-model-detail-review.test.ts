import { describe, expect, it } from "vitest";
import { parseOfficialModelDetail } from "./models/$provider/$model";

describe("model detail independent parser review", () => {
  it("does not allow malformed image pricing to crash the rendered pricing projection", () => {
    const detail = parseOfficialModelDetail(
      {
        data: {
          model: { id: "fixture/image" },
          imageEndpoints: [
            { provider_name: "Fixture", pricing: { image: "0.01" } },
          ],
          imageEndpointsAvailable: true,
        },
      },
      "fixture/image",
    );
    expect(() =>
      detail.imageEndpoints.flatMap((endpoint) =>
        (endpoint.pricing ?? []).map((price) => price.cost_usd),
      ),
    ).not.toThrow();
    expect(detail.imageEndpointsAvailable).toBe(false);
    expect(detail.imageEndpointFacts).toEqual({
      state: "unavailable",
      reason: "invalid_schema",
      upstreamStatus: null,
    });
  });
});
