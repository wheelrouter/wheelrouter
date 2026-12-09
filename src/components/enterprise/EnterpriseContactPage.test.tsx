// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnterpriseContactPage } from "./EnterpriseContactPage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function aboutYou() {
  fireEvent.change(screen.getByLabelText("Contact Email *"), {
    target: { value: "test@example.invalid" },
  });
  fireEvent.change(screen.getByLabelText("What are you reaching out for? *"), {
    target: { value: "sales" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}
describe("Enterprise contact page", () => {
  it("requires email and intent, advances with keyboard focus, and retains values on Back", () => {
    render(<EnterpriseContactPage />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Continue" }).hasAttribute("disabled"),
    ).toBe(true);
    aboutYou();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Your needs" }),
    );
    fireEvent.change(screen.getByLabelText("Name *"), {
      target: { value: "Example User" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Contact Email *").getAttribute("value")).toBe(
      "test@example.invalid",
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Name *").getAttribute("value")).toBe(
      "Example User",
    );
  });
  it("exports actual details locally and never claims delivery", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<EnterpriseContactPage />);
    aboutYou();
    fireEvent.change(screen.getByLabelText("Name *"), {
      target: { value: "Example User" },
    });
    fireEvent.change(screen.getByLabelText("Country *"), {
      target: { value: "US" },
    });
    fireEvent.change(
      screen.getByLabelText(
        "Current monthly inference spend across all gateways and providers *",
      ),
      { target: { value: "Under $15K" } },
    );
    fireEvent.click(screen.getByLabelText("Data Processing Agreement (DPA)"));
    fireEvent.click(screen.getByRole("button", { name: "Copy inquiry" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.calls[0][0]).toContain("Country: United States");
    expect(writeText.mock.calls[0][0]).toContain(
      "Data Processing Agreement (DPA)",
    );
    expect(screen.getByRole("status").textContent).toContain(
      "It has not been sent.",
    );
  });
  it("retains the draft and offers download after clipboard failure", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
    });
    render(<EnterpriseContactPage />);
    aboutYou();
    fireEvent.change(screen.getByLabelText("Name *"), {
      target: { value: "Example User" },
    });
    fireEvent.change(screen.getByLabelText("Country *"), {
      target: { value: "CN" },
    });
    fireEvent.change(
      screen.getByLabelText(
        "Current monthly inference spend across all gateways and providers *",
      ),
      { target: { value: "Under $15K" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy inquiry" }));
    expect(
      await screen.findByText("Could not copy. Download your inquiry instead."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Name *").getAttribute("value")).toBe(
      "Example User",
    );
    expect(
      screen.getByRole("button", { name: "Download inquiry" }),
    ).toBeTruthy();
  });
});
