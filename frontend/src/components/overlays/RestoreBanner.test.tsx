import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { announceWorkspaceReplace } from "../../store/workspaceReplace";
import { showRestoreBanner } from "./RestoreBanner";

const banner = () => screen.queryByText(/This is the recovery copy, not a project file/);

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  document.body.innerHTML = "";
});

describe("restore banner", () => {
  it("stays until another project replaces the restored one", async () => {
    await act(async () => void showRestoreBanner("2 datasets", 0));
    expect(banner()).toHaveTextContent("Restored 2 datasets from the autosave");
    expect(screen.getByRole("button", { name: "Save as…" })).toBeInTheDocument();
    await act(async () => announceWorkspaceReplace());
    expect(banner()).toBeNull();
  });

  it("goes away once the work is saved to a file", async () => {
    await act(async () => void showRestoreBanner("1 dataset", 0));
    await act(async () => useApp.setState({ browserFileName: "a.dwk" }));
    expect(banner()).toBeNull();
  });

  it("is not shown over a project that replaced the restored one while the notice loaded", async () => {
    await act(async () => void showRestoreBanner("1 dataset", 0, () => true)); // an Open landed first
    expect(banner()).toBeNull();
    await act(async () => void showRestoreBanner("1 dataset", 0, () => false));
    expect(banner()).not.toBeNull();
  });
});
