import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHECKING_DRIVE, sayWhileSlow } from "./slowStatus";

const line = { status: "", setStatus: (s: string) => void (line.status = s) };

beforeEach(() => {
  vi.useFakeTimers();
  line.status = "";
});
afterEach(() => vi.useRealTimers());

describe("two waits show the same note", () => {
  it("a second wait that ends at once leaves the first one's note up", async () => {
    let answer!: () => void;
    const slow = sayWhileSlow(new Promise<void>((resolve) => (answer = resolve)), CHECKING_DRIVE, () => line);
    await vi.advanceTimersByTimeAsync(1000);
    await sayWhileSlow(Promise.resolve(), CHECKING_DRIVE, () => line);
    expect(line.status).toBe(CHECKING_DRIVE);
    answer();
    await slow;
    expect(line.status).toBe("");
  });

  it("the note goes only when the last of two slow waits ends", async () => {
    const answers: (() => void)[] = [];
    const wait = () => sayWhileSlow(new Promise<void>((resolve) => answers.push(resolve)), CHECKING_DRIVE, () => line);
    const first = wait();
    const second = wait();
    await vi.advanceTimersByTimeAsync(1000);
    answers[1]!();
    await second;
    expect(line.status).toBe(CHECKING_DRIVE);
    answers[0]!();
    await first;
    expect(line.status).toBe("");
  });
});
