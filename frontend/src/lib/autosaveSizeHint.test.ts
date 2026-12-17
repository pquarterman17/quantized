import { describe, expect, it } from "vitest";

import { autosaveErrorText, isSizeFailure } from "./autosaveSizeHint";
import { isAutosaveSizeError, SIZE_ERROR_PREFIX } from "./autosaveSizeFlag";

const CHROMIUM = "The serialized keys and/or value are too large (size=246425900 bytes, max=133169152 bytes).";

describe("autosaveErrorText", () => {
  it("explains Chromium's IndexedDB cap with the snapshot size and what to do", () => {
    const text = autosaveErrorText(new Error(CHROMIUM), 246_425_900);
    expect(isAutosaveSizeError(text)).toBe(true);
    expect(text).toContain("about 235 MB");
    expect(text).toContain("limit is about 127 MB");
    expect(text).toContain("File ▸ Save workspace");
  });

  it("recognises quota and string-length failures without a size", () => {
    const quota = new DOMException("full", "QuotaExceededError");
    expect(isSizeFailure(quota)).toBe(true);
    expect(isSizeFailure(new RangeError("Invalid string length"))).toBe(true);
    expect(autosaveErrorText(quota).startsWith(SIZE_ERROR_PREFIX)).toBe(true);
    expect(autosaveErrorText(quota)).not.toContain("this snapshot");
  });

  it("leaves other failures exactly as they were", () => {
    expect(autosaveErrorText(new Error("IndexedDB open failed"))).toBe("IndexedDB open failed");
    expect(autosaveErrorText("boom")).toBe("storage unavailable");
    expect(isAutosaveSizeError("IndexedDB open failed")).toBe(false);
    expect(isAutosaveSizeError(null)).toBe(false);
  });
});
