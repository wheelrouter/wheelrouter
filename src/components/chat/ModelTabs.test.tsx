// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelTabs } from "./ModelTabs";
const models = [
  {
    id: "provider/example-model",
    name: "Example Model",
    reasoningEnabled: false,
  },
];
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Selected chat model actions", () => {
  it("connects the Add Model trigger to the picker dialog state", () => {
    const onAdd = vi.fn();
    const { rerender } = render(
      <ModelTabs
        modelPickerOpen={false}
        models={models}
        onAdd={onAdd}
        onRemove={vi.fn()}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Add Model" });
    expect(trigger.getAttribute("aria-controls")).toBe("chat-model-picker");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");

    fireEvent.click(trigger);
    expect(onAdd).toHaveBeenCalledTimes(1);
    rerender(
      <ModelTabs
        modelPickerOpen
        models={models}
        onAdd={onAdd}
        onRemove={vi.fn()}
      />,
    );
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("disables reasoning for unsupported models and preserves an unknown provider default", () => {
    const onToggleReasoning = vi.fn();
    const { rerender } = render(
      <ModelTabs
        models={[{ ...models[0], reasoningSupported: false }]}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onToggleReasoning={onToggleReasoning}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Model actions: Example Model" }),
    );
    expect(
      screen.getByRole("button", { name: "Enable reasoning — Unavailable" }),
    ).toHaveProperty("disabled", true);
    rerender(
      <ModelTabs
        models={[
          {
            ...models[0],
            reasoningEnabled: undefined,
            reasoningSupported: true,
          },
        ]}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onToggleReasoning={onToggleReasoning}
      />,
    );
    const toggle = screen.getByRole("button", {
      name: "Reasoning: provider default (click to enable)",
    });
    expect(toggle.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(toggle);
    expect(onToggleReasoning).toHaveBeenCalledWith(models[0].id);
  });
  it("opens a compact toolbar, duplicates the selected instance, and restores focus on Escape", () => {
    const onDuplicate = vi.fn();
    render(<ModelTabs models={models} onAdd={vi.fn()} onRemove={vi.fn()} onDuplicate={onDuplicate} />);
    const trigger = screen.getByRole("button", { name: "Model actions: Example Model" });
    fireEvent.click(trigger);
    expect(screen.getByRole("toolbar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate model" }));
    expect(onDuplicate).toHaveBeenCalledWith("provider/example-model");
    expect(screen.queryByRole("toolbar")).toBeNull();
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("never pretends unavailable reasoning and display controls are active", () => {
    render(<ModelTabs models={models} onAdd={vi.fn()} onRemove={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Model actions: Example Model" }),
    );
    for (const name of [
      "Model color — Unavailable",
      "Enable reasoning — Unavailable",
      "Hide model responses — Unavailable",
      "Parameters — Unavailable",
    ]) {
      expect(screen.getByRole("button", { name })).toHaveProperty(
        "disabled",
        true,
      );
    }
    expect(
      screen.getByRole("button", { name: "Remove Example Model" }),
    ).toHaveProperty("disabled", true);
  });
  it("calls real owner callbacks for color, visibility, reasoning, parameters and removal", () => {
    const onColorChange = vi.fn(),
      onToggleVisibility = vi.fn(),
      onToggleReasoning = vi.fn(),
      onOpenParameters = vi.fn(),
      onRemove = vi.fn();
    render(
      <ModelTabs
        models={models}
        onAdd={vi.fn()}
        onRemove={onRemove}
        onColorChange={onColorChange}
        onToggleVisibility={onToggleVisibility}
        onToggleReasoning={onToggleReasoning}
        onOpenParameters={onOpenParameters}
        allowRemoveLast
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Model actions: Example Model" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Model color" }));
    fireEvent.click(screen.getByRole("button", { name: "Blue" }));
    expect(onColorChange).toHaveBeenCalledWith(models[0].id, "#3b82f6");
    fireEvent.click(
      screen.getByRole("button", { name: "Hide model responses" }),
    );
    expect(onToggleVisibility).toHaveBeenCalledWith(models[0].id);
    fireEvent.click(screen.getByRole("button", { name: "Enable reasoning" }));
    expect(onToggleReasoning).toHaveBeenCalledWith(models[0].id);
    fireEvent.click(screen.getByRole("button", { name: "Parameters" }));
    expect(onOpenParameters).toHaveBeenCalledWith(models[0].id);
    expect(screen.queryByRole("toolbar")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Example Model" }),
    );
    expect(onRemove).toHaveBeenCalledWith(models[0].id);
  });
  it("disables duplication when four instances are already selected", () => {
    const onDuplicate = vi.fn();
    render(<ModelTabs models={Array.from({length: 4}, (_, index) => ({ ...models[0], id: `instance-${index}` }))} onAdd={vi.fn()} onRemove={vi.fn()} onDuplicate={onDuplicate} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Model actions: Example Model" })[0]);
    const duplicate = screen.getByRole("button", { name: "Duplicate model" });
    expect(duplicate).toHaveProperty("disabled", true);
    fireEvent.click(duplicate);
    expect(onDuplicate).not.toHaveBeenCalled();
  });
});
