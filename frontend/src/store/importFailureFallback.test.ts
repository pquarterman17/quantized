// When the lazy failure-toast chunk will not load, the plain toast still says why the import failed.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/importFailureToast", () => {
  throw new Error("chunk failed to load");
});
vi.mock("../lib/api", async (original) => ({
  ...(await original<object>()),
  uploadFile: vi.fn(async () => {
    throw new Error("bad superblock");
  }),
}));

import { useToasts } from "./toasts";
import { useApp } from "./useApp";

beforeEach(() => useToasts.setState({ toasts: [] }));

describe("import failure with no notification chunk", () => {
  it("keeps the parser's reason in the fallback toast", async () => {
    await useApp.getState().importFiles([new File(["x"], "a.h5")]);
    const danger = useToasts.getState().toasts.filter((t) => t.kind === "danger");
    expect(danger.map((t) => t.msg)).toEqual([expect.stringContaining("bad superblock")]);
  });
});
