// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayModels, type GatewayModel } from "#/lib/ai/models";
import {
  useChatCompletion,
  type UseChatCompletionOptions,
} from "./use-chat-completion";

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: vi.fn(),
    removeItem: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const thinkingModel: GatewayModel = {
  ...gatewayModels[0],
  id: "provider/thinking",
  supportedParameters: ["reasoning"],
};
const plainModel: GatewayModel = {
  ...gatewayModels[0],
  id: "provider/plain",
  supportedParameters: ["temperature"],
};
function options(
  models: GatewayModel[],
  reasoningEnabledByModel?: Readonly<Record<string, boolean>>,
): UseChatCompletionOptions {
  const room = {
    id: "room-1",
    title: "Room",
    messages: [],
    modelIds: models.map((model) => model.id),
    updatedAt: "",
  };
  return {
    activeRoom: room,
    rooms: [room],
    primaryModel: models[0],
    availableModels: models,
    selectedModels: models,
    primaryProviderPreflight: null,
    prompt: "hello",
    t: (key) => key,
    setPrompt: vi.fn(),
    appendMessages: vi.fn(),
    replaceMessage: vi.fn(),
    setActiveRoomId: vi.fn(),
    setStatus: vi.fn(),
    reasoningEnabledByModel,
  };
}
function mockDispatch() {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({}, { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
function requests(
  fetchMock: ReturnType<typeof mockDispatch>,
): Array<{ model: string; reasoning?: { enabled: boolean } }> {
  return fetchMock.mock.calls
    .filter(([url]) => url === "/api/chat/completions")
    .map(([, init]) => JSON.parse(String(init?.body)));
}
describe("Per-model reasoning request settings", () => {
  it("keeps a failed duplicate identity across persisted recovery and global Retry", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    const selected = [
      { ...thinkingModel, instanceId: thinkingModel.id },
      { ...thinkingModel, instanceId: "duplicate-b" },
    ];
    const input = options(selected, { [thinkingModel.id]: true, "duplicate-b": false });
    input.userId = "retry-user";
    input.activeRoom = { ...input.activeRoom!, modelIds: [thinkingModel.id], messages: [{ id: "user-1", role: "user", content: "Retry question", createdAt: "" }] };
    input.rooms = [input.activeRoom];
    const fetchMock = mockDispatch();
    const first = renderHook(() => useChatCompletion(input));
    await act(async () => first.result.current.sendPrompt("Retry question", { modelId: thinkingModel.id, modelInstanceId: "duplicate-b" }));
    expect(first.result.current.lastFailure).toMatchObject({ model: thinkingModel.id, model_instance_id: "duplicate-b" });
    first.unmount();
    const second = renderHook(() => useChatCompletion(input));
    expect(second.result.current.lastFailure?.model_instance_id).toBe("duplicate-b");
    fetchMock.mockClear();
    vi.mocked(input.appendMessages).mockClear();
    await act(async () => { second.result.current.retryLastFailedRequest(); });
    expect(requests(fetchMock)).toHaveLength(1);
    expect(requests(fetchMock)[0]).toMatchObject({ model: thinkingModel.id, reasoning: { enabled: false } });
    expect(vi.mocked(input.appendMessages).mock.calls[0][1][0]).toMatchObject({ modelInstanceId: "duplicate-b", role: "assistant" });
  });

  it("dispatches duplicate instances with the same canonical ID and independent history, reasoning, and reply IDs", async () => {
    const instances = [{ id: thinkingModel.id, modelId: thinkingModel.id }, { id: "duplicate-1", modelId: thinkingModel.id }];
    const selected = instances.map((instance) => ({ ...thinkingModel, instanceId: instance.id }));
    const input = options(selected, { [thinkingModel.id]: true, "duplicate-1": false });
    const history = instances.map((instance, index) => ({
      id: `history-${index}`, content: `History ${index}`, modelId: thinkingModel.id,
      modelInstanceId: instance.id, role: "assistant" as const, createdAt: "2026-09-10T00:00:00.000Z",
    }));
    input.activeRoom = { ...input.activeRoom!, modelIds: [thinkingModel.id], modelInstances: instances, messages: history };
    input.rooms = [input.activeRoom];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [{ message: { content: "Answer" } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useChatCompletion(input));
    await act(async () => result.current.sendPrompt());
    const dispatches = fetchMock.mock.calls.filter(([url]) => url === "/api/chat/completions").map(([, init]) => JSON.parse(String(init?.body)));
    expect(dispatches).toHaveLength(2);
    expect(dispatches.map((body) => body.model)).toEqual([thinkingModel.id, thinkingModel.id]);
    expect(dispatches.map((body) => body.reasoning)).toEqual([{ enabled: true }, { enabled: false }]);
    expect(dispatches[0].messages).toContainEqual({ role: "assistant", content: "History 0" });
    expect(dispatches[0].messages).not.toContainEqual({ role: "assistant", content: "History 1" });
    expect(dispatches[1].messages).toContainEqual({ role: "assistant", content: "History 1" });
    const replies = vi.mocked(input.appendMessages).mock.calls[0][1].filter((message) => message.role === "assistant");
    expect(new Set(replies.map((message) => message.id)).size).toBe(2);
    expect(replies.map((message) => message.modelInstanceId)).toEqual(instances.map((instance) => instance.id));
    for (const reply of replies) expect(input.replaceMessage).toHaveBeenCalledWith(input.activeRoom.id, reply.id, expect.objectContaining({ content: "Answer", modelId: thinkingModel.id, status: "sent" }));

    fetchMock.mockClear();
    await act(async () => result.current.sendPrompt("retry", { modelId: thinkingModel.id, modelInstanceId: "duplicate-1" }));
    const retries = requests(fetchMock);
    expect(retries).toEqual([{ ...retries[0], model: thinkingModel.id, reasoning: { enabled: false } }]);
  });

  it("sends reasoning only to a selected model that advertises support during fan-out", async () => {
    const fetchMock = mockDispatch();
    const input = options([thinkingModel, plainModel], {
      [thinkingModel.id]: true,
      [plainModel.id]: true,
    });
    const { result } = renderHook(() => useChatCompletion(input));
    await act(async () => result.current.sendPrompt());
    expect(requests(fetchMock)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          model: thinkingModel.id,
          reasoning: { enabled: true },
        }),
        expect.objectContaining({ model: plainModel.id }),
      ]),
    );
    expect(
      requests(fetchMock).find((request) => request.model === plainModel.id),
    ).not.toHaveProperty("reasoning");
  });
  it("omits reasoning when the user has not chosen a setting", async () => {
    const fetchMock = mockDispatch();
    const { result } = renderHook(() =>
      useChatCompletion(options([thinkingModel])),
    );
    await act(async () => result.current.sendPrompt());
    expect(requests(fetchMock)[0]).not.toHaveProperty("reasoning");
  });
  it("uses the latest explicit off setting for a retry without leaking another model preference", async () => {
    const fetchMock = mockDispatch();
    const first = options([thinkingModel], { [thinkingModel.id]: true });
    const { result, rerender } = renderHook(
      ({ input }) => useChatCompletion(input),
      { initialProps: { input: first } },
    );
    rerender({
      input: {
        ...first,
        reasoningEnabledByModel: {
          [thinkingModel.id]: false,
          [plainModel.id]: true,
        },
      },
    });
    await act(async () =>
      result.current.sendPrompt("retry", { modelId: thinkingModel.id }),
    );
    expect(requests(fetchMock)[0]).toMatchObject({
      model: thinkingModel.id,
      reasoning: { enabled: false },
    });
  });
});
