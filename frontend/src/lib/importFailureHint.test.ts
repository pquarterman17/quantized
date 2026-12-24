import { describe, expect, it } from "vitest";
import { importFailureHint, importSummary } from "./importFailureHint";

describe("importFailureHint", () => {
  it.each(["a.h5", "a.NXS", "a.mat", "a.ibw", "a.curves", "a.png", "a.TIF", "a.tiff", "a.jpg", "a.jpeg"])(
    "points binary %s at no wizard (its error already says what to do)",
    (name) => {
      expect(importFailureHint(name)).toBe("");
    },
  );

  it("still points a text-like file at the Import with options", () => {
    expect(importFailureHint("scan.csv")).toContain("Import with options");
    expect(importFailureHint("noext")).toContain("Import with options");
  });

  it("names a server that is down instead of pointing at the wizard (soak issue 7)", () => {
    const line = importSummary(0, 1, "scan.csv: Failed to fetch", "scan.csv");
    expect(line).not.toContain("Import with options");
    expect(line).toContain("qz server is not responding");
    expect(line).toContain("reload this page");
  });

  it("names a stale token after a qz relaunch and says to reload", () => {
    const line = importSummary(0, 1, "scan.csv: missing or invalid API token", "scan.csv");
    expect(line).not.toContain("Import with options");
    expect(line).toContain("qz was relaunched");
    expect(line).toContain("reload this page");
  });

  it("keeps the wizard hint for a genuine parse failure", () => {
    expect(importSummary(0, 1, "scan.csv: could not detect columns", "scan.csv")).toContain("Import with options");
  });

  it("names the platform shortcut and never shows the Mac glyph off macOS (UX-Q)", () => {
    expect(importFailureHint("scan.csv", "", false)).toContain("Ctrl+K");
    expect(importFailureHint("scan.csv", "", false)).not.toContain("⌘");
    expect(importFailureHint("scan.csv", "", true)).toContain("⌘K");
  });

  it("keeps the status line short: the file and what to do, never the parser's text", () => {
    const technical = "scan.csv: could not detect columns in line 3 of /a/very/long/path";
    expect(importSummary(0, 1, technical, "scan.csv")).not.toContain("detect columns");
    expect(importSummary(0, 1, "a.h5: bad superblock", "a.h5")).toBe("Import failed: a.h5 — see View ▸ Notifications");
    expect(importSummary(1, 3, technical, "scan.csv", 2)).toBe("Imported 1 of 3; import failed: 2 files — see View ▸ Notifications");
  });
});
