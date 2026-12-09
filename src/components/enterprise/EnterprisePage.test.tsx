// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnterpriseInquiryDialog, EnterprisePage } from "./EnterprisePage";
import { enterpriseCopy } from "./enterprise-copy";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function fillInquiry() {
  fireEvent.change(screen.getByLabelText("Full name"), {
    target: { value: "Test User" },
  });
  fireEvent.change(screen.getByLabelText("Work email"), {
    target: { value: "test@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: "Example Team" },
  });
  fireEvent.change(screen.getByLabelText("What are you looking to build?"), {
    target: { value: "A support assistant" },
  });
}
describe("Enterprise inquiry", () => {
  it("navigates sales links to the standalone contact form", () => {
    render(<EnterprisePage />);
    for (const link of screen.getAllByRole("link", { name: "Contact sales" })) {
      expect(link.getAttribute("href")).toBe("/enterprise/form?locale=en");
    }
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("keeps the draft local and exports the supplied requirements without pretending to send them", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(
      <EnterpriseInquiryDialog
        copy={enterpriseCopy.en}
        provider={false}
        onInquiry={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
    fillInquiry();
    fireEvent.click(screen.getByRole("button", { name: "Copy inquiry" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const exported = writeText.mock.calls[0][0];
    expect(exported).toContain("Work email: test@example.com");
    expect(exported).toContain("Company: Example Team");
    expect(exported).toContain("A support assistant");
    expect(
      await screen.findByText("Inquiry copied. It has not been sent."),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Company"), {
      target: { value: "Changed team" },
    });
    expect(screen.getByRole("status").textContent).toBe("");
  });
  it("retains form data when clipboard export fails and offers a download", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
    });
    render(
      <EnterpriseInquiryDialog
        copy={enterpriseCopy.en}
        provider={false}
        onInquiry={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fillInquiry();
    fireEvent.click(screen.getByRole("button", { name: "Copy inquiry" }));
    expect(
      await screen.findByText("Could not copy. Download your inquiry instead."),
    ).toBeTruthy();
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe(
      "Example Team",
    );
    expect(
      screen.getByRole("button", { name: "Download inquiry" }),
    ).toBeTruthy();
  });
  it("makes provider resources and closing available in Chinese", () => {
    const onInquiry = vi.fn();
    const onClose = vi.fn();
    render(
      <EnterpriseInquiryDialog
        copy={enterpriseCopy["zh-CN"]}
        provider
        onInquiry={onInquiry}
        onClose={onClose}
      />,
    );
    expect(
      screen.getByRole("link", { name: "查看 API 协议" }).getAttribute("href"),
    ).toBe("/openapi.json");
    fireEvent.click(screen.getByRole("button", { name: "准备咨询内容" }));
    expect(onInquiry).toHaveBeenCalledOnce();
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { bubbles: false, cancelable: true }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("downloads a local inquiry without submitting it to a service", async () => {
    const createObjectURL = vi.fn(() => "blob:enterprise-inquiry");
    const filenames: string[] = [];
    const download = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        filenames.push(this.download);
      });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    render(
      <EnterpriseInquiryDialog
        copy={enterpriseCopy.en}
        provider={false}
        onInquiry={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fillInquiry();
    fireEvent.click(screen.getByRole("button", { name: "Download inquiry" }));
    expect(
      await screen.findByText("Inquiry downloaded. It has not been sent."),
    ).toBeTruthy();
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(download).toHaveBeenCalledOnce();
    expect(filenames).toEqual(["ai-gateway-enterprise-inquiry.txt"]);
  });
});
