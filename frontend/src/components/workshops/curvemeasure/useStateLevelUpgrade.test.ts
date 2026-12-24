import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { useStateLevelUpgrade } from "./useStateLevelUpgrade";

describe("useStateLevelUpgrade", () => {
  it("does not add a later measurement after the upgrade's own run was dropped", () => {
    const add = vi.fn();
    const base = {
      method: "band" as "state" | "band", setMethod: () => undefined, run: async () => undefined, add,
      hasResult: false, busy: false, error: null as string | null,
    };
    const { result, rerender } = renderHook((p: typeof base) => useStateLevelUpgrade(p), { initialProps: base });
    act(() => result.current.start());
    rerender({ ...base, method: "state" }); // measures
    rerender({ ...base, method: "state", busy: true });
    // The worksheet was switched while it ran: it ends with no result for the panel and no error.
    rerender({ ...base, method: "state" });
    // The user's own, later measurement must not be written without being asked.
    rerender({ ...base, method: "state", busy: true });
    rerender({ ...base, method: "state", hasResult: true });
    expect(add).not.toHaveBeenCalled();
  });

  it("adds the upgrade's own result once", () => {
    const add = vi.fn();
    const { result } = renderHook(() => {
      const [method, setMethod] = useState<"state" | "band">("band");
      const [busy, setBusy] = useState(false);
      const [hasResult, setHasResult] = useState(false);
      // As the real run: busy is set synchronously, in the same batch as the hook's own phase change.
      const upgrade = useStateLevelUpgrade({ method, setMethod, add, busy, hasResult, error: null, run: async () => setBusy(true) });
      return { upgrade, finish: () => { setHasResult(true); setBusy(false); } };
    });
    act(() => result.current.upgrade.start());
    expect(add).not.toHaveBeenCalled();
    act(() => result.current.finish());
    act(() => result.current.finish());
    expect(add).toHaveBeenCalledTimes(1);
  });
});
