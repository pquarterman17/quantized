// A command that fails because the qz server stopped answering reports the cause and remedy, not the browser's bare "Failed to fetch".
import { beforeEach, describe, expect, it } from "vitest";

import { withConnectionHint } from "../lib/connectionHint";
import { toast, useToasts } from "./toasts";
import { useApp } from "./useApp";

describe("withConnectionHint", () => {
  it("names the cause behind a bare network failure, once", () => {
    const once = withConnectionHint("export failed: Failed to fetch");
    expect(once).toMatch(/qz server is not responding/);
    expect(withConnectionHint(once)).toBe(once);
  });
  it("does not mistake a code chunk that would not load for the server going away", () => {
    expect(withConnectionHint("Pack preview failed: chunk load failed")).toBe("Pack preview failed: chunk load failed");
    expect(withConnectionHint("export failed: Load failed")).toMatch(/not responding/); // Safari's bare network failure
  });
  it("leaves every other message alone", () => {
    expect(withConnectionHint("export failed: no data")).toBe("export failed: no data");
  });
});

describe("failure surfaces carry the hint", () => {
  beforeEach(() => useToasts.setState({ toasts: [] }));
  it("a danger status line", () => {
    useApp.getState().setStatus("export failed: Failed to fetch", "danger");
    const s = useApp.getState();
    expect(s.status).toMatch(/not responding/);
    expect(s.statusDanger).toBe(s.status); // still the red-dot marker
  });
  it("a danger toast, but not an info one", () => {
    toast("export failed: Failed to fetch", "danger");
    toast("Failed to fetch is what we call it", "info");
    const msgs = useToasts.getState().toasts.map((t) => t.msg);
    expect(msgs[0]).toMatch(/not responding/);
    expect(msgs[1]).toBe("Failed to fetch is what we call it");
  });
  it("an ok status line is not rewritten", () => {
    useApp.getState().setStatus("Failed to fetch", "ok");
    expect(useApp.getState().status).toBe("Failed to fetch");
  });
});
