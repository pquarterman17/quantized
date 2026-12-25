import { beforeEach, describe, expect, it } from "vitest";

import {
  LIBRARY_VIEW_PREFS_KEY,
  loadLibraryBrowserLayout,
  saveLibraryBrowserLayout,
} from "./libraryViewPrefs";

beforeEach(() => localStorage.removeItem(LIBRARY_VIEW_PREFS_KEY));

const stored = (value: object) => localStorage.setItem(LIBRARY_VIEW_PREFS_KEY, JSON.stringify(value));

describe("Library browser layout preference", () => {
  it("defaults to the table for missing, malformed, and unknown values", () => {
    expect(loadLibraryBrowserLayout()).toBe("table");
    localStorage.setItem(LIBRARY_VIEW_PREFS_KEY, "not json");
    expect(loadLibraryBrowserLayout()).toBe("table");
    stored({ layout: "future" });
    expect(loadLibraryBrowserLayout()).toBe("table");
  });

  it("reads the column views older builds saved", () => {
    stored({ mode: "tiles" });
    expect(loadLibraryBrowserLayout()).toBe("tiles");
    stored({ mode: "details" });
    expect(loadLibraryBrowserLayout()).toBe("table");
    stored({ mode: "tree" });
    expect(loadLibraryBrowserLayout()).toBe("table");
  });

  it("round-trips the layout", () => {
    saveLibraryBrowserLayout("tiles");
    expect(loadLibraryBrowserLayout()).toBe("tiles");
    saveLibraryBrowserLayout("table");
    expect(loadLibraryBrowserLayout()).toBe("table");
  });
});
