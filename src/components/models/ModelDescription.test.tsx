// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ModelDescription } from "./ModelDescription";
afterEach(cleanup);
it("renders catalog model links and emphasis without showing Markdown syntax", () => {
  render(
    <ModelDescription
      text="Smaller than [GPT-4 Omni](/models/openai/gpt-4o), with **text** output."
      expanded={false}
    />,
  );
  expect(
    screen.getByRole("link", { name: "GPT-4 Omni" }).getAttribute("href"),
  ).toBe("/models/openai/gpt-4o");
  expect(screen.getByText("text").closest("strong")).not.toBeNull();
});
it("does not execute provider HTML or link to script protocols", () => {
  const { container } = render(
    <ModelDescription
      text={"[Bad](javascript:alert) <img src=x onerror=alert(1)>"}
      expanded
    />,
  );
  expect(screen.queryByRole("link")).toBeNull();
  expect(container.querySelector("img")).toBeNull();
});
