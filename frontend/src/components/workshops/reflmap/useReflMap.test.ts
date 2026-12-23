import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { extractReflMap, type ReflMapResponse } from "../../../lib/api/reflMap";
import type { DataStruct } from "../../../lib/types";
import { useReflMap } from "./useReflMap";

vi.mock("../../../lib/api/reflMap", () => ({ extractReflMap: vi.fn() }));

type Call = { options: Record<string, unknown>; quick: boolean; signal?: AbortSignal; reply: (n: number) => Promise<void> };
let calls: Call[] = [];
const map = (): DataStruct => ({ time: [0], values: [[0]], labels: ["a"], units: [""], metadata: {} });

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  vi.mocked(extractReflMap).mockImplementation((body, signal) => new Promise<ReflMapResponse>((resolve) => {
    calls.push({
      options: body.options as Record<string, unknown>, quick: !!body.quick, signal,
      reply: async (n) => {
        await act(async () => resolve({ curve: { ...map(), time: [n] }, details: { checks: body.quick ? null : { verdict: "ok", checks: [] } } } as unknown as ReflMapResponse));
      },
    });
  }));
});
afterEach(() => vi.useRealTimers());

const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(250); });

describe("useReflMap", () => {
  it("waits for typing to stop, and a newer setting drops the older request", async () => {
    const data = map();
    const h = renderHook(() => useReflMap("m1", data));
    await tick();
    expect(calls).toHaveLength(1);
    act(() => h.result.current.patch({ band: "0.1" }));
    await tick();
    expect(calls[0].signal?.aborted).toBe(true);
    await calls[1].reply(2);
    await calls[0].reply(1); // late, and out of date
    expect(h.result.current.result?.curve.time).toEqual([2]);
    expect(h.result.current.fresh).toBe(true);
  });

  it("asks for quick curves during a drag and for the checks when it ends", async () => {
    const data = map();
    const h = renderHook(() => useReflMap("m1", data));
    await tick();
    await calls[0].reply(1);
    act(() => { h.result.current.setDragging(true); h.result.current.patch({ band: "0.1" }); });
    await tick();
    act(() => h.result.current.patch({ band: "0.2" }));
    await tick();
    expect(calls).toHaveLength(2); // one at a time while dragging
    await calls[1].reply(2);
    await tick();
    expect(calls[2].options).toEqual({ bandHalfWidth: 0.2 });
    expect(calls[2].quick).toBe(true);
    await calls[2].reply(3);
    expect(h.result.current.fresh).toBe(false); // not saveable until checked
    act(() => h.result.current.setDragging(false));
    await tick();
    await calls[3].reply(4);
    expect(calls[3].quick).toBe(false);
    expect(h.result.current.fresh).toBe(true);
  });

  it("never shows a changed map the old map's curve", async () => {
    let data = map();
    const h = renderHook(() => useReflMap("m1", data));
    await tick();
    await calls[0].reply(1);
    data = map();
    h.rerender();
    expect(h.result.current.result).toBeNull();
    expect(h.result.current.fresh).toBe(false);
  });

  it("aborts when the window closes", async () => {
    const data = map();
    const h = renderHook(() => useReflMap("m1", data));
    await tick();
    h.unmount();
    expect(calls[0].signal?.aborted).toBe(true);
  });
});
