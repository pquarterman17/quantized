import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useToasts } from "../store/toasts";
import { answerNameDialog } from "../test/nameDialog";
import { useApp } from "../store/useApp";
import { saveBlob } from "./download";

const messages = (): string[] => useToasts.getState().toasts.map((t) => t.msg);

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("every download says which file was written", () => {
  it("toasts the file name and place, once per save, newest wins", () => {
    saveBlob(new Blob(["a"]), "a.csv");
    saveBlob(new Blob(["b"]), "b.pdf");
    expect(messages()).toEqual(["Downloaded b.pdf"]);
  });
  it("stays quiet for a caller that words its own", () => {
    saveBlob(new Blob(["a"]), "a.txt", true);
    expect(messages()).toEqual([]);
  });

  it("says a project save through the download fallback once", async () => {
    useApp.setState({ datasets: [{ id: "d", name: "d", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } }] });
    answerNameDialog(); // a first Save asks what to call it
    await useApp.getState().saveWorkspace();
    await expect.poll(messages).toEqual(["saved project — 1 dataset"]);
  });
});
