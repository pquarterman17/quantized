// openPageWithSign must not throw when the environment has no requestAnimationFrame (a test environment torn down
// while a page open is still in flight raised "requestAnimationFrame is not defined" as an unhandled rejection).
import { afterEach, describe, expect, it, vi } from "vitest";
import { openPageWithSign } from "./pageOpenSign";

afterEach(() => vi.unstubAllGlobals());

describe("openPageWithSign without requestAnimationFrame", () => {
  it("still applies and resolves", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const apply = vi.fn();
    await expect(openPageWithSign(apply, () => true)).resolves.toBeUndefined();
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
