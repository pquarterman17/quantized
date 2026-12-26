// The numbered close protocol, every interleaving forced: a model of the
// shell's guard (quantized/desktop_close_guard.py, src-tauri/src/close_guard.rs)
// takes the page's decisions, and each decision's ARRIVAL at the shell and its
// REPLY to the page are held on deferreds, so a second close press lands in
// exactly the window under test. Nothing here waits on a clock.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shellCookie } from "../test/fakeShell";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { CLOSE_REQUESTED, installCloseGuard } from "./closeGuard";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import "../store/moreActionsReady";

const autosave = vi.hoisted(() => ({ busy: false }));
vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => autosave.busy }));

interface Gate {
  promise: Promise<void>;
  open: () => void;
}
const gate = (): Gate => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
};
const OPEN: Gate = { promise: Promise.resolve(), open: () => {} };

type Decision = { close: boolean; seq?: number };

/** The shell's guard, as far as numbers go: it holds the newest request it
 *  sent, and a decision counts only if it names that one. */
const shell = {
  phase: "armed" as "armed" | "held" | "closing",
  held: 0,
  requests: 0,
  acks: 0,
  /** Every decision that reached the shell, and whether it was honoured. */
  seen: [] as (Decision & { honoured: boolean })[],
  /** Decisions the page has sent, arrived or not. */
  sent: [] as Decision[],
  arrive: OPEN,
  reply: OPEN,
  replyWith: { ok: true } as { ok: boolean; error?: string },
  /** Holds the answer to "which jobs are running?" (asked before a question and while leaving). */
  jobs: OPEN,
  /** That answer is an error: the page cannot tell whether a job runs. */
  jobsFail: false,
  /** The user presses close: the shell's half only. Returns the number. */
  take(): number {
    if (this.phase === "closing") throw new Error("the window has closed");
    this.requests += 1;
    this.held = this.requests;
    this.phase = "held";
    return this.held;
  },
  decide(d: Decision): void {
    const honoured = this.phase === "held" && d.seq === this.held;
    this.seen.push({ ...d, honoured });
    if (honoured) this.phase = d.close ? "closing" : "armed";
  },
};

const send = (seq: number) =>
  act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq } })));
/** The user presses close and the page gets the request. */
const pressClose = () => send(shell.take());

const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;
let hidden = 0;
const onHide = () => void hidden++;

const dataset = {
  id: "d1",
  name: "run",
  data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
};

beforeEach(() => {
  Object.assign(shell, { phase: "armed", held: 0, requests: 0, acks: 0, seen: [], sent: [], arrive: OPEN, reply: OPEN });
  Object.assign(shell, { jobs: OPEN, jobsFail: false });
  shell.replyWith = { ok: true };
  hidden = 0;
  autosave.busy = false;
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  window.addEventListener("pagehide", onHide);
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url === "/api/jobs") {
      await shell.jobs.promise;
      return shell.jobsFail ? new Response("", { status: 500 }) : json({ jobs: [] });
    }
    if (url.endsWith("/close_ack")) shell.acks += 1;
    if (!url.endsWith("/close_decision")) return json({ ok: true });
    const decision = JSON.parse(String(init?.body)) as Decision;
    const { arrive, reply, replyWith } = shell;
    shell.sent.push(decision);
    await arrive.promise;
    shell.decide(decision);
    await reply.promise;
    return json(replyWith);
  }) as typeof fetch;
  useApp.setState({ datasets: [dataset] });
  useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
  useApp.getState().markProjectDirty();
  dispose = installCloseGuard();
});

afterEach(() => {
  shell.arrive.open();
  shell.reply.open();
  shell.jobs.open();
  dispose?.();
  dispose = null;
  cleanup();
  document.body.innerHTML = "";
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  window.removeEventListener("pagehide", onHide);
  globalThis.fetch = realFetch;
});

const questions = () => screen.queryAllByRole("alertdialog");
const question = () => screen.findByRole("alertdialog");
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
const sent = (n: number) => waitFor(() => expect(shell.sent).toHaveLength(n));
const seen = (n: number) => waitFor(() => expect(shell.seen).toHaveLength(n));
const acked = (n: number) => waitFor(() => expect(shell.acks).toBe(n));
/** Let everything already settled run: the page has nothing left in flight. */
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

describe("a close pressed again around Cancel", () => {
  it("keep-open reached the shell first: the second request is asked once, after the reply", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    await press("Cancel");
    await seen(1); // the shell has "keep open" and is armed again...
    expect(shell.phase).toBe("armed");
    await pressClose(); // ...so this press is a new request, while the page still waits
    await acked(2);
    expect(questions()).toHaveLength(0); // not yet: one decision at a time
    shell.reply.open();
    await question();
    expect(questions()).toHaveLength(1);
    await press("Don't save");
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([
      { close: false, seq: 1, honoured: true },
      { close: true, seq: 2, honoured: true },
    ]);
    expect(hidden).toBe(1);
  });

  it.each(["Cancel", "Don't save"])(
    "the second press reached the shell first: the old keep-open is ignored and %s answers the new one",
    async (answer) => {
      await pressClose();
      await question();
      shell.arrive = gate();
      await press("Cancel");
      await sent(1); // on its way, not there yet
      await pressClose(); // the shell now holds request 2
      await acked(2);
      shell.arrive.open(); // "keep open" for request 1 lands on a shell holding 2
      await question();
      expect(shell.seen).toEqual([{ close: false, seq: 1, honoured: false }]);
      expect(shell.phase).toBe("held");
      expect(questions()).toHaveLength(1);
      expect(hidden).toBe(0); // nothing left the page for an answer the shell ignored
      await press(answer);
      await seen(2);
      expect(shell.seen[1]).toEqual({ close: answer !== "Cancel", seq: 2, honoured: true });
      expect(shell.phase).toBe(answer === "Cancel" ? "armed" : "closing");
      expect(hidden).toBe(answer === "Cancel" ? 0 : 1);
    },
  );

  it("several presses during one delivery are one more question", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    await press("Cancel");
    await seen(1);
    await pressClose();
    await pressClose();
    await acked(3);
    shell.reply.open();
    await question();
    await press("Cancel");
    await seen(2);
    await settle();
    expect(shell.seen[1]).toEqual({ close: false, seq: 3, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  it("reads the work again for the second question", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    await press("Cancel");
    await seen(1);
    await pressClose();
    await acked(2);
    useApp.getState().markProjectClean(); // saved meanwhile: nothing left to ask
    shell.reply.open();
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(questions()).toHaveLength(0);
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
  });

  it("still answers the remembered request when the delivery failed", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    shell.replyWith = { ok: false, error: "shell channel is closed" };
    await press("Cancel");
    await seen(1);
    shell.replyWith = { ok: true };
    await pressClose();
    await acked(2);
    shell.reply.open();
    await question();
    expect(useToasts.getState().toasts.filter((t) => t.kind === "danger")).toHaveLength(1);
    await press("Cancel");
    await seen(2);
    expect(shell.seen[1]).toEqual({ close: false, seq: 2, honoured: true });
  });

  it("opens nothing for a remembered request once the guard is disposed", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    await press("Cancel");
    await seen(1);
    await pressClose();
    await acked(2);
    dispose?.();
    dispose = null;
    shell.reply.open();
    await settle();
    await settle();
    expect(questions()).toHaveLength(0);
    expect(shell.sent).toHaveLength(1);
  });
});

describe("a close pressed again while the question is up", () => {
  it("is covered by that question, whose answer names the newer request", async () => {
    await pressClose();
    await question();
    await pressClose();
    await acked(2);
    expect(questions()).toHaveLength(1);
    await press("Cancel");
    await seen(1);
    expect(shell.seen).toEqual([{ close: false, seq: 2, honoured: true }]);
    await settle();
    expect(questions()).toHaveLength(0); // and it is not asked a second time
  });

  it("is covered while the chosen Save is still writing", async () => {
    const writing = gate();
    useApp.setState({
      saveWorkspace: async () => {
        await writing.promise;
        useApp.getState().markProjectClean();
      },
    });
    await pressClose();
    await question();
    await press("Save");
    await pressClose();
    await acked(2);
    writing.open();
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([{ close: true, seq: 2, honoured: true }]);
    expect(questions()).toHaveLength(0);
  });
});

describe("a close pressed again while a close is going ahead", () => {
  it("before the decision is sent: not asked, and the decision names it", async () => {
    await pressClose();
    await question();
    autosave.busy = true; // the page is still leaving
    await press("Don't save");
    await waitFor(() => expect(hidden).toBe(1));
    await pressClose();
    await acked(2);
    autosave.busy = false;
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([{ close: true, seq: 2, honoured: true }]);
    expect(questions()).toHaveLength(0);
  });

  it("after it is sent, the shell holding the newer one: closed without a second question", async () => {
    await pressClose();
    await question();
    shell.arrive = gate();
    await press("Don't save");
    await sent(1);
    await pressClose();
    await acked(2);
    expect(hidden).toBe(1); // left once, for the close it sent
    shell.arrive.open(); // "close" for request 1 lands on a shell holding 2
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([
      { close: true, seq: 1, honoured: false },
      { close: true, seq: 2, honoured: true },
    ]);
    expect(questions()).toHaveLength(0);
    // Once for each `close` it sent. The second is not skipped: it is the one
    // just before the window really closes, and the page was live in between.
    expect(hidden).toBe(2);
  });

  it("the newer request reaching the page only after the reply: still closed, not asked", async () => {
    await pressClose();
    await question();
    shell.arrive = gate();
    await press("Don't save");
    await sent(1);
    const second = shell.take(); // pressed; its event is still on the way to the page
    shell.arrive.open();
    await seen(1);
    await settle(); // the page has its reply and is idle
    expect(shell.phase).toBe("held");
    expect(hidden).toBe(1);
    await send(second);
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
    expect(hidden).toBe(2); // once for each `close` it sent, as above
  });

  it("asks again if the work changed after Don't save", async () => {
    await pressClose();
    await question();
    shell.arrive = gate();
    await press("Don't save");
    await sent(1);
    const second = shell.take();
    shell.arrive.open();
    await seen(1);
    await settle();
    act(() => useApp.getState().markProjectDirty()); // work nobody was asked about
    await send(second);
    await question();
    expect(shell.phase).toBe("held");
    expect(shell.sent).toHaveLength(1);
  });

  it("covers one further request about the same work, not a second", async () => {
    await pressClose();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed"; // a window that stayed open all the same
    await settle();
    await pressClose();
    await seen(2); // the close that answer allowed
    expect(shell.sent[1]).toEqual({ close: true, seq: 2 });
    expect(questions()).toHaveLength(0);
    shell.phase = "armed";
    await settle();
    await pressClose();
    await question(); // the one after it is asked
    expect(shell.sent).toHaveLength(2);
  });

  it("work changed after Don't save is asked about, and again after Cancel", async () => {
    await pressClose();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed"; // a window that stayed open all the same
    useApp.getState().markProjectDirty();
    await settle();
    await pressClose();
    await press("Cancel");
    await seen(2);
    await settle();
    await pressClose();
    await question();
  });

  it("another document at the same revision is asked about", async () => {
    await pressClose();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed"; // a window that stayed open all the same
    act(() => useApp.setState((s) => ({ docEpoch: s.docEpoch + 1 }))); // the project was replaced
    await settle();
    await pressClose();
    await question();
    expect(shell.sent).toHaveLength(1);
  });

  // Not a rule of the numbering: as before it, an edit made while the window
  // is closing is closed over (open owner decision, BUG-053). What the
  // numbering adds is only that the one decision names the newer request.
  it.each(["Don't save", "Save"])("once the page has left after %s it sends the close, whatever happens meanwhile", async (how) => {
    useApp.setState({ saveWorkspace: async () => void useApp.getState().markProjectClean() });
    await pressClose();
    await question();
    autosave.busy = true; // the page is still leaving: jobs stopped, page-hide fired
    await press(how);
    await waitFor(() => expect(hidden).toBe(1));
    act(() => useApp.getState().markProjectDirty());
    await pressClose();
    await acked(2);
    autosave.busy = false;
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([{ close: true, seq: 2, honoured: true }]);
    expect(questions()).toHaveLength(0);
    expect(hidden).toBe(1);
  });
});

// Whether an earlier "Don't save" answers a request is settled when the request
// is taken up, not later: however slow the page then is, the user is not asked
// again about work they said to discard, after the page has already left. The
// clock is stubbed and jumps a minute to show that no time limit is read.
describe("Don't save and a slow page", () => {
  /** Request 1 answered "Don't save"; `close 1` is on its way to a shell that holds request 2. */
  async function discardedWithASecondPress(): Promise<void> {
    await pressClose();
    await question();
    shell.arrive = gate();
    await press("Don't save");
    await sent(1);
    await pressClose();
    await acked(2);
  }
  let now = 1_000;
  let clock: { mockRestore: () => void } | null = null;
  const later = () => void (now += 60_000);
  beforeEach(() => {
    now = 1_000;
    clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => clock?.mockRestore());

  it("a slow answer about running jobs does not bring the question back", async () => {
    await discardedWithASecondPress();
    shell.jobs = gate();
    shell.arrive.open();
    await seen(1); // ignored; the page takes up request 2 and asks which jobs run
    await settle();
    later();
    shell.jobs.open();
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  it("a slow leave does not bring the question back", async () => {
    await discardedWithASecondPress();
    autosave.busy = true; // for request 2: storage is slow, the page is still leaving
    shell.arrive.open();
    await seen(1);
    await waitFor(() => expect(hidden).toBe(2));
    await settle();
    expect(shell.sent).toHaveLength(1);
    later();
    autosave.busy = false;
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  it("the same for a request that reached the page only after the reply", async () => {
    await pressClose();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed"; // a window that stayed open all the same
    await settle();
    shell.jobs = gate();
    now += 4_999; // it arrives inside the window; the jobs query then crosses it
    await pressClose();
    await acked(2);
    later();
    shell.jobs.open();
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  /** "Don't save" answered and its reply back, but the window stayed open and the shell is armed. */
  async function discardedAndStillOpen(): Promise<void> {
    await pressClose();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed";
    await settle();
  }

  it("a request arriving just inside the window closes without a question, once", async () => {
    await discardedAndStillOpen();
    now += 4_999;
    await pressClose();
    await seen(2);
    expect(shell.sent[1]).toEqual({ close: true, seq: 2 });
    expect(questions()).toHaveLength(0);
    shell.phase = "armed";
    await settle();
    await pressClose(); // straight after again, but the answer was used
    expect((await question()).textContent).toContain("Save changes to a.dwk?");
    expect(shell.sent).toHaveLength(2);
  });

  it("the window starts at the reply to the close, not at the answer or the send", async () => {
    await pressClose();
    await question();
    shell.reply = gate();
    await press("Don't save");
    await seen(1);
    shell.phase = "armed"; // a window that stayed open all the same
    now += 6_000; // the reply is slow: longer than the window
    shell.reply.open();
    await settle();
    now += 4_999;
    await pressClose();
    await seen(2);
    expect(shell.sent[1]).toEqual({ close: true, seq: 2 });
    expect(questions()).toHaveLength(0);
  });

  it("a request arriving after the window is asked about the same unchanged work", async () => {
    await discardedAndStillOpen();
    now += 5_001;
    await pressClose();
    expect((await question()).textContent).toContain("Save changes to a.dwk?");
    expect(shell.sent).toHaveLength(1);
    await press("Don't save");
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
  });

  it("arrived inside the window, then a slow leave across it: still not asked", async () => {
    await discardedAndStillOpen();
    autosave.busy = true; // storage is slow: the page is still leaving
    now += 4_999;
    await pressClose();
    await waitFor(() => expect(hidden).toBe(2));
    later();
    autosave.busy = false;
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  it("the native Keep open came first, and close is pressed long after: asked", async () => {
    await pressClose();
    await question();
    shell.phase = "armed"; // the page was slow to acknowledge; the user said "Keep open" natively
    await press("Don't save");
    await seen(1);
    expect(shell.seen[0]).toEqual({ close: true, seq: 1, honoured: false });
    await settle();
    later();
    await pressClose();
    expect((await question()).textContent).toContain("Save changes to a.dwk?");
    expect(shell.sent).toHaveLength(1);
  });

  it("no answer about running jobs: asked about the jobs only, and Close anyway closes", async () => {
    await discardedWithASecondPress();
    shell.jobs = gate();
    shell.jobsFail = true;
    shell.arrive.open();
    await seen(1);
    await settle();
    later();
    shell.jobs.open(); // the page gives up asking
    const text = (await question()).textContent ?? "";
    expect(text).toContain("Could not check whether a job is still running.");
    expect(text).not.toContain("Save changes");
    await press("Close anyway");
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
  });

  it("a request that joins the one in hand is answered with it", async () => {
    await discardedWithASecondPress();
    shell.jobs = gate();
    shell.arrive.open();
    await seen(1);
    await settle();
    await pressClose(); // while request 2 is still asking which jobs run
    await acked(3);
    later();
    shell.jobs.open();
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 3, honoured: true });
    expect(questions()).toHaveLength(0);
  });

  it("changed work is asked about however the request arrived", async () => {
    await discardedWithASecondPress();
    shell.jobs = gate();
    shell.arrive.open();
    await seen(1);
    await settle();
    act(() => useApp.getState().markProjectDirty()); // while request 2 asks which jobs run
    shell.jobs.open();
    await question();
    expect(shell.sent).toHaveLength(1);
    await press("Cancel");
    await seen(2);
    expect(shell.seen[1]).toEqual({ close: false, seq: 2, honoured: true });
  });
});

describe("numbers the page does not answer", () => {
  it("an event without a number is not acknowledged and asks nothing", async () => {
    await act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED)));
    await act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq: "1" } })));
    await act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq: 0 } })));
    await settle();
    expect(shell.acks).toBe(0);
    expect(questions()).toHaveLength(0);
    expect(shell.sent).toHaveLength(0);
  });

  // Real: pywebview sends each request from its own thread.
  it("an older number that arrives after a newer one is acknowledged and dropped", async () => {
    shell.take();
    const second = shell.take(); // the shell holds 2; its event overtakes request 1's
    await send(second);
    await question();
    await send(1);
    await acked(2);
    await settle();
    expect(questions()).toHaveLength(1);
    await press("Cancel");
    await seen(1);
    expect(shell.seen).toEqual([{ close: false, seq: 2, honoured: true }]);
    await settle();
    expect(questions()).toHaveLength(0);
  });

  it("a repeated or older number is acknowledged and changes nothing", async () => {
    await send(shell.take());
    await send(shell.take());
    await question();
    await send(1);
    await send(2);
    await acked(4);
    expect(questions()).toHaveLength(1);
    await press("Cancel");
    await seen(1);
    expect(shell.seen).toEqual([{ close: false, seq: 2, honoured: true }]);
  });
});
