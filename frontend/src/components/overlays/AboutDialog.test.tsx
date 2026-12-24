import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getJSON } from "../../lib/api/http";
import { buildMismatch, type AboutInfo } from "../../lib/buildAgreement";
import { APP_VERSION } from "../../lib/buildInfo";
import { buildUiCommands } from "../../commands/uiCommands";
import { setAboutOpen, useAboutDialog } from "../../store/aboutDialog";
import { useApp } from "../../store/useApp";
import AboutDialog from "./AboutDialog";

vi.mock("../../lib/api/http", async (orig) => ({ ...(await orig<object>()), getJSON: vi.fn() }));

const info: AboutInfo = {
  version: APP_VERSION, commit: null, python: "3.13.1", platform: "Linux 6 (x86_64)",
  license: "Apache-2.0", built: "2026-01-02T03:04:05Z", stale: null,
};

afterEach(() => {
  setAboutOpen(false);
  cleanup();
});

describe("About dialog", () => {
  it("shows the versions, licence, links and Copy diagnostics", async () => {
    vi.mocked(getJSON).mockResolvedValue(info);
    setAboutOpen(true);
    render(<AboutDialog />);
    expect(await screen.findByText("3.13.1")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAccessibleName("About Quantized");
    expect(screen.getByText("Apache-2.0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Changelog" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when the interface and the server disagree", async () => {
    vi.mocked(getJSON).mockResolvedValue({ ...info, version: "99.0.0" });
    setAboutOpen(true);
    render(<AboutDialog />);
    expect((await screen.findByRole("alert")).textContent).toContain("server is 99.0.0");
  });

  it("is opened by the Help command", () => {
    const cmd = buildUiCommands(useApp.getState).find((c) => c.id === "about");
    expect(cmd?.group).toBe("Help");
    void cmd?.run();
    expect(useAboutDialog.getState().open).toBe(true);
  });
});

describe("buildMismatch", () => {
  it.each([
    [{ ...info, stale: "files changed" }, "abc1234", "files changed"],
    [{ ...info, commit: "f".repeat(40) }, "abc1234", "built from abc1234"],
  ])("names the disagreement", (i, sha, text) => {
    expect(buildMismatch(i, APP_VERSION, sha)).toContain(text);
  });
  it("is silent for a matching or unknown SHA", () => {
    expect(buildMismatch({ ...info, commit: `abc1234${"0".repeat(33)}` }, APP_VERSION, "abc1234")).toBeNull();
    expect(buildMismatch({ ...info, commit: "f".repeat(40) }, APP_VERSION, "unknown")).toBeNull();
  });
});
