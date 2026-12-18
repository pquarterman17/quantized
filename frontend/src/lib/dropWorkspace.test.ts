// A .dwk dropped on the window opens as a workspace; it must never reach the dataset importer.

import { beforeEach, describe, expect, it, vi } from "vitest";

const openWorkspaceFile = vi.fn();
vi.mock("./openWorkspaceCommand", () => ({ openWorkspaceFile: (...a: unknown[]) => openWorkspaceFile(...a) }));
vi.mock("../commands/fileCommandsLazy", () => ({ confirmReplaceWorkspace: vi.fn() }));

import { importDroppedFiles } from "./fileDrop";
import { isWorkspaceFile } from "./dropWorkspace";

const drop = (files: File[]) => ({ dataTransfer: { files } }) as unknown as Event & { dataTransfer: DataTransfer | null };

beforeEach(() => openWorkspaceFile.mockClear());

describe("dropping a workspace file", () => {
  it("recognises .dwk in any case and nothing else", () => {
    expect(isWorkspaceFile(new File([""], "a.dwk"))).toBe(true);
    expect(isWorkspaceFile(new File([""], "A.DWK"))).toBe(true);
    expect(isWorkspaceFile(new File([""], "a.dwk.csv"))).toBe(false);
  });

  it("opens the workspace and does not import it as data", async () => {
    const importFiles = vi.fn();
    const f = new File(["{}"], "run.dwk");
    importDroppedFiles(drop([f]), importFiles);
    await vi.waitFor(() => expect(openWorkspaceFile.mock.calls[0]?.[3]).toBe(f));
    expect(importFiles).not.toHaveBeenCalled();
  });

  it("still imports ordinary data files", () => {
    const importFiles = vi.fn();
    const f = new File(["x,y\n1,2\n"], "a.csv");
    importDroppedFiles(drop([f]), importFiles);
    expect(importFiles).toHaveBeenCalledWith([f]);
    expect(openWorkspaceFile).not.toHaveBeenCalled();
  });
});
