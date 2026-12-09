import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#/lib/api-keys.server", () => ({
  findUserIdByApiKey: vi.fn(),
}));

const { findUserIdByApiKey } = vi.mocked(await import("#/lib/api-keys.server"));
const {
  handleVideoContentGetRequest,
  handleVideoGenerationApiPost,
  handleVideoJobGetRequest,
  validateVideoGenerationRequestBodyForTest,
} = await import("#/lib/ai/video-api.server");

describe("Video API compatibility", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("validates the official video generation request fields", () => {
    const result = validateVideoGenerationRequestBodyForTest({
      aspect_ratio: "16:9",
      duration: 8,
      frame_images: [
        {
          frame_type: "first_frame",
          image_url: { url: "https://example.com/start.png" },
          type: "image_url",
        },
      ],
      model: "google/veo-3.1",
      prompt: "A serene mountain landscape at sunset",
      resolution: "720p",
      size: "1280x720",
    });

    expect(result).toMatchObject({
      aspect_ratio: "16:9",
      duration: 8,
      model: "google/veo-3.1",
      prompt: "A serene mountain landscape at sunset",
      resolution: "720p",
      size: "1280x720",
    });
  });

  it("rejects invalid frame image metadata", async () => {
    const result = validateVideoGenerationRequestBodyForTest({
      frame_images: [
        {
          image_url: { url: "https://example.com/start.png" },
          type: "image_url",
        },
      ],
      model: "google/veo-3.1",
      prompt: "A mountain",
    });

    expect(result).toBeInstanceOf(Response);
    const body = await (result as Response).json();

    expect((result as Response).status).toBe(400);
    expect(body.error).toMatchObject({
      code: "invalid_frame_type",
      param: "frame_images.0.frame_type",
    });
  });

  it("authenticates and returns stable 501 responses while video storage is uncertified", async () => {
    mockApiKey();

    const create = await handleVideoGenerationApiPost(
      jsonRequest("/videos", {
        model: "google/veo-3.1",
        prompt: "A serene mountain landscape at sunset",
      }),
    );
    const job = await handleVideoJobGetRequest(
      authedRequest("/videos/job-abc123"),
      "job-abc123",
    );
    const content = await handleVideoContentGetRequest(
      authedRequest("/videos/job-abc123/content?index=0"),
      "job-abc123",
    );

    expect(create.status).toBe(501);
    expect((await create.json()).error.code).toBe(
      "unsupported_openrouter_endpoint",
    );
    expect(job.status).toBe(501);
    expect((await job.json()).error.param).toBe("jobId");
    expect(content.status).toBe(501);
    expect((await content.json()).error.param).toBe("jobId");
  });

  it("rejects malformed video content index values", async () => {
    mockApiKey();

    const response = await handleVideoContentGetRequest(
      authedRequest("/videos/job-abc123/content?index=-1"),
      "job-abc123",
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({
      code: "invalid_index",
      param: "index",
    });
  });
});

function jsonRequest(path: string, body: Record<string, unknown>) {
  return new Request(`https://gateway.example${path}`, {
    body: JSON.stringify(body),
    headers: {
      authorization: "Bearer sk-agw_test",
      "content-type": "application/json",
    },
    method: "POST",
  });
}

function authedRequest(path: string) {
  return new Request(`https://gateway.example${path}`, {
    headers: { authorization: "Bearer sk-agw_test" },
  });
}

function mockApiKey() {
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [],
    apiKeyId: "key_video",
    apiKeyHash: "hash_video",
    apiKeyName: "Video key",
    creatorUserId: "user_123",
    budgetResetInterval: "monthly",
    canManageKeys: false,
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000,
    userId: "user_123",
    workspaceId: null,
  });
}
