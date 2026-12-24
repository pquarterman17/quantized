import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useToasts } from "../store/toasts";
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
    expect(messages()).toEqual(["Saved b.pdf to your downloads"]);
  });
  it("stays quiet for a caller that words its own", () => {
    saveBlob(new Blob(["a"]), "a.txt", true);
    expect(messages()).toEqual([]);
  });
});
