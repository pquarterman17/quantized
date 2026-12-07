// The title drawing loads by itself at app start (`richLabelsLoader`), in every test that builds a plot too. A static link from it to the store
// made that import so long that a quick test file was torn down in the middle of it, and the run failed with "Cannot load ... after the
// environment was torn down". So the store must not be reachable from it without a dynamic import.
import { expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ store: false }));
vi.mock("../store/useApp", () => {
  loaded.store = true;
  return { useApp: {} };
});

it("the title drawing does not load the store", async () => {
  const m = await import("./uplotRichLabels");
  expect(Object.keys(m).length).toBeGreaterThan(0);
  expect(loaded.store).toBe(false);
});

it("the marks (they load by themselves as well) do not load the store", async () => {
  const m = await import("./marksImpl");
  expect(Object.keys(m).length).toBeGreaterThan(0);
  expect(loaded.store).toBe(false);
});
