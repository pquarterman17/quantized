import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { toast, useToasts } from "./toasts";

beforeEach(() => useToasts.setState({ toasts: [] }));

describe("an import toast that stands for the latest import", () => {
  it("takes down the earlier import toast instead of stacking beside it", () => {
    toast("imported a.dat - Al not plotted", "ok", { actions: [{ label: "Plot all", onClick() {} }], replaces: "import" });
    toast("saved", "ok");
    toast("imported b.raw - Si not plotted", "ok", { actions: [{ label: "Plot all", onClick() {} }], replaces: "import" });
    const msgs = useToasts.getState().toasts.map((t) => t.msg);
    expect(msgs).toEqual(["saved", "imported b.raw - Si not plotted"]);
  });

  it("leaves toasts that do not name a family alone", () => {
    toast("one");
    toast("two");
    expect(useToasts.getState().toasts).toHaveLength(2);
  });
});

describe("the stack beside an open modal (stylesheet)", () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../styles/platform.css"), "utf8");
  it("moves to the status-bar row while a modal backdrop is up", () => {
    const rule = /\.qzk-app:has\(\.qz-overlay-backdrop\) \.qzk-toaster\.qzk-toaster\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/bottom:\s*1px/);
    expect(rule).toMatch(/left:\s*50%/);
  });
});
