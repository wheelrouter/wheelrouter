// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DiscoverMediaSections } from "./DiscoverMediaSections";
import {
  imageExamples,
  videoExamples,
  speechExamples,
} from "#/lib/discovery-media";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";

const language = vi.hoisted(() => ({ locale: "en" }));
vi.mock("#/lib/i18n", () => ({ useI18n: () => language }));
beforeEach(() => {
  language.locale = "en";
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, "paused", { configurable: true, value: false });
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, "paused", { configurable: true, value: true });
    this.dispatchEvent(new Event("pause"));
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("uses observed public media and local catalog IDs without inventing availability", () => {
  const ids = new Set(openRouterDiscoverySnapshot.models.map((m) => m.id));
  for (const item of [...imageExamples, ...videoExamples])
    expect(ids.has(item.id)).toBe(true);
  for (const item of [...imageExamples, ...videoExamples, ...speechExamples]) {
    expect(new URL(item.src).origin).toBe("https://model-assets.openrouter.ai");
  }
  render(<DiscoverMediaSections />);
  expect(
    screen
      .getByRole("link", { name: "View all image models" })
      .getAttribute("href"),
  ).toBe("/collections/image-models?locale=en");
  expect(
    screen
      .getByRole("link", { name: "View all video models" })
      .getAttribute("href"),
  ).toBe("/collections/video-models?locale=en");
  expect(
    screen
      .getByRole("link", { name: "View all speech models on OpenRouter" })
      .getAttribute("target"),
  ).toBe("_blank");
  expect(
    screen.getByText(/Samples do not imply model availability/),
  ).toBeTruthy();
  expect(screen.getAllByRole("region").length).toBe(3);
});

it("plays, pauses, seeks, and stops the previous sample when another starts", async () => {
  const { container } = render(<DiscoverMediaSections />);
  const audio = container.querySelector("audio")!;
  Object.defineProperty(audio, "duration", { configurable: true, value: 13 });
  fireEvent.loadedMetadata(audio);
  const name = speechExamples[0].name;
  fireEvent.click(screen.getByRole("button", { name: `Play ${name}` }));
  await waitFor(() =>
    expect(
      screen
        .getByRole("button", { name: `Pause ${name}` })
        .hasAttribute("disabled"),
    ).toBe(false),
  );
  fireEvent.change(screen.getByRole("slider", { name: `Seek ${name}` }), {
    target: { value: "6" },
  });
  expect(audio.currentTime).toBe(6);
  fireEvent.click(screen.getByRole("button", { name: `Pause ${name}` }));
  expect(audio.paused).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: `Play ${name}` }));
  await waitFor(() => expect(audio.paused).toBe(false));
  fireEvent.click(
    screen.getByRole("button", { name: `Play ${speechExamples[1].name}` }),
  );
  await waitFor(() => expect(audio.paused).toBe(true));
});

it("exposes failed audio retry and image fallback, with Chinese labels", async () => {
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
    new Error("unavailable"),
  );
  language.locale = "zh-CN";
  const { container } = render(<DiscoverMediaSections />);
  expect(screen.getByRole("heading", { name: "语音模型" })).toBeTruthy();
  const row = screen.getByRole("region", { name: "图片模型" });
  fireEvent.error(within(row).getAllByRole("img")[0]);
  expect(screen.getByText("示例图片暂不可用")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: `播放 ${speechExamples[0].name}` }),
  );
  await screen.findByText("示例加载失败，点击播放重试。");
  fireEvent.click(
    screen.getByRole("button", { name: `播放 ${speechExamples[0].name}` }),
  );
  await waitFor(() =>
    expect(container.querySelector("audio")!.paused).toBe(false),
  );
  expect(screen.queryByText("示例加载失败，点击播放重试。")).toBeNull();
});
