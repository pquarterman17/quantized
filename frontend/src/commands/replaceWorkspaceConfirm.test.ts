// "Confirm before replacing the project" (owner decision 2026-11-25, ON by
// default): an open over unsaved work asks Save / Don't save / Cancel (it was a
// Replace confirm before the project model); Don't save replaces, Cancel
// keeps everything, an empty workspace never prompts, and the pref turns the
// prompt off for every open path.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { replaceWorkspace, replaceWorkspaceSafely } = vi.hoisted(() => ({
  replaceWorkspace: vi.fn(() => true),
  replaceWorkspaceSafely: vi.fn(() => true),
}));
vi.mock("../components/overlays/UnsavedCloseDialog", () => import("../test/saveQuestion"));
vi.mock("../lib/openWorkspaceReplace", async (orig) => ({
  ...(await orig<typeof import("../lib/openWorkspaceReplace")>()),
  replaceWorkspace,
  replaceWorkspaceSafely,
}));

import { needsReplaceConfirm } from "../lib/openWorkspaceReplace";
import { setWorkflowPrefs } from "../lib/workflowPrefsEdit";
import type { LoadedWorkspace } from "../lib/workspace";
import { useApp } from "../store/useApp";
import { confirmReplaceWorkspace, confirmReplaceWorkspaceSafely } from "./fileCommandsLazy";
import { answer, openUnsavedCloseDialog as asked } from "../test/saveQuestion";

const ws = {} as LoadedWorkspace;
const s = useApp.getState;
const ds = { id: "a", name: "a", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } };
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
  asked.mockReset().mockImplementation(() => answer("discard"));
  replaceWorkspace.mockClear();
  replaceWorkspaceSafely.mockClear();
  useApp.setState({ datasets: [] });
});
afterEach(() => useApp.setState({ datasets: [] }));

describe("replace-workspace confirm", () => {
  it("is on by default and asks over a non-empty project; Accept replaces", async () => {
    useApp.setState({ datasets: [ds] });
    expect(needsReplaceConfirm(s)).toBe(true);
    await confirmReplaceWorkspace(s, ws);
    await tick();
    expect(asked).toHaveBeenCalledWith(expect.objectContaining({ unsaved: true, name: null, message: expect.stringContaining("1 dataset") }));
    expect(replaceWorkspace).toHaveBeenCalledTimes(1);
  });

  it("Cancel keeps the project (nothing replaced), for open and open-without-layout", async () => {
    asked.mockImplementation(() => answer("cancel"));
    useApp.setState({ datasets: [ds] });
    await confirmReplaceWorkspace(s, ws);
    await confirmReplaceWorkspaceSafely(s, ws);
    await tick();
    expect(asked).toHaveBeenCalledTimes(2);
    expect(replaceWorkspace).not.toHaveBeenCalled();
    expect(replaceWorkspaceSafely).not.toHaveBeenCalled();
  });

  it("an empty project gets no prompt and opens straight away", async () => {
    expect(needsReplaceConfirm(s)).toBe(false);
    await confirmReplaceWorkspace(s, ws);
    await confirmReplaceWorkspaceSafely(s, ws);
    expect(asked).not.toHaveBeenCalled();
    expect(replaceWorkspace).toHaveBeenCalledTimes(1);
    expect(replaceWorkspaceSafely).toHaveBeenCalledTimes(1);
  });

  it("pref off: a non-empty project is replaced without asking", async () => {
    setWorkflowPrefs({ confirmReplaceWorkspace: false });
    useApp.setState({ datasets: [ds] });
    expect(needsReplaceConfirm(s)).toBe(false);
    await confirmReplaceWorkspace(s, ws);
    await confirmReplaceWorkspaceSafely(s, ws);
    expect(asked).not.toHaveBeenCalled();
    expect(replaceWorkspace).toHaveBeenCalledTimes(1);
    expect(replaceWorkspaceSafely).toHaveBeenCalledTimes(1);
  });
});
