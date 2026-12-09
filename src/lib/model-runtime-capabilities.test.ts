import { describe, expect, it } from "vitest";

import { resolveModelRuntimeCapability } from "#/lib/model-runtime-capabilities";

describe("resolveModelRuntimeCapability", () => {
  it("returns the executable chat endpoint for callable text models", () => {
    expect(
      resolveModelRuntimeCapability({
        callable: true,
        inputModalities: ["text", "image"],
        outputModalities: ["text"],
      }),
    ).toEqual({
      kind: "chat-completions",
      method: "POST",
      path: "/v1/chat/completions",
      status: "executable",
    });
  });

  it("returns the executable embeddings endpoint for callable embedding models", () => {
    expect(
      resolveModelRuntimeCapability({
        callable: true,
        inputModalities: ["text"],
        outputModalities: ["embeddings"],
      }),
    ).toEqual({
      kind: "embeddings",
      method: "POST",
      path: "/v1/embeddings",
      status: "executable",
    });
  });

  it.each([
    [
      "image",
      "image-generation",
      "/images",
      "Image generation is not executable yet",
    ],
    [
      "speech",
      "speech",
      "/audio/speech",
      "Speech generation is not executable yet",
    ],
    [
      "transcription",
      "transcription",
      "/audio/transcriptions",
      "Transcription is not executable yet",
    ],
    ["rerank", "rerank", "/rerank", "Reranking is not executable yet"],
    [
      "video",
      "video-generation",
      "/videos",
      "Video generation is not executable yet",
    ],
  ] as const)(
    "marks %s contract routes as planned instead of executable",
    (modality, kind, path, reason) => {
      expect(
        resolveModelRuntimeCapability({
          callable: true,
          inputModalities: ["text"],
          outputModalities: [modality],
        }),
      ).toEqual({
        kind,
        path,
        reason: expect.stringContaining(reason),
        status: "planned",
      });
    },
  );

  it("marks generic audio output unavailable without inventing an endpoint", () => {
    expect(
      resolveModelRuntimeCapability({
        callable: true,
        inputModalities: ["text"],
        outputModalities: ["audio"],
      }),
    ).toEqual({
      reason: expect.stringContaining("Audio output is not executable yet"),
      status: "unavailable",
    });
  });

  it("does not expose executable endpoints for discovery-only models", () => {
    expect(
      resolveModelRuntimeCapability({
        callable: false,
        inputModalities: ["text"],
        outputModalities: ["text"],
      }),
    ).toEqual({
      reason: "This model is not configured for runtime requests.",
      status: "unavailable",
    });
  });

  it.each([
    {
      callable: true,
      inputModalities: [],
      outputModalities: ["text"],
    },
    {
      callable: true,
      inputModalities: ["text"],
      outputModalities: null,
    },
  ])("rejects missing modality metadata", (input) => {
    expect(resolveModelRuntimeCapability(input)).toEqual({
      reason: "Runtime modality metadata is missing.",
      status: "unavailable",
    });
  });

  it.each([
    {
      callable: true,
      inputModalities: ["telepathy"],
      outputModalities: ["text"],
    },
    {
      callable: true,
      inputModalities: ["text"],
      outputModalities: ["other"],
    },
  ])("rejects unknown input or output modalities", (input) => {
    expect(resolveModelRuntimeCapability(input)).toEqual({
      reason: "This model uses runtime modalities that are not supported.",
      status: "unavailable",
    });
  });
});
