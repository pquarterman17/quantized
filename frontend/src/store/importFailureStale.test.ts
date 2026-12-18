// A failure toast about a file goes away when that file later imports; failures of other files stay.
import { beforeEach, describe, expect, it } from "vitest";

import { toastImportFailure } from "../lib/importFailureToast";
import { dropImportFailureToast } from "./importFailureFamily";
import { useToasts } from "./toasts";

beforeEach(() => useToasts.setState({ toasts: [] }));

describe("stale import failure toast", () => {
  it("is dropped when the same file imports; others stay", () => {
    toastImportFailure("a.csv", "a.csv: file empty or only comments", undefined, { added: 0, failed: 1, total: 1 });
    toastImportFailure("b.csv", "b.csv: file empty or only comments", undefined, { added: 0, failed: 1, total: 1 });
    expect(useToasts.getState().toasts).toHaveLength(2);
    dropImportFailureToast("a.csv");
    const left = useToasts.getState().toasts;
    expect(left).toHaveLength(1);
    expect(left[0].msg).toContain("b.csv");
  });
  it("a second failure of the same file replaces the first", () => {
    toastImportFailure("a.csv", "a.csv: file empty or only comments");
    toastImportFailure("a.csv", "a.csv: file empty or only comments");
    expect(useToasts.getState().toasts).toHaveLength(1);
  });
});
