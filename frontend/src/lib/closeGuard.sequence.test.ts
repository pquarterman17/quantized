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
    if (url === "/api/jobs") return json({ jobs: [] });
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
    shell.arrive.open(); // "close" for request 1 lands on a shell holding 2
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen).toEqual([
      { close: true, seq: 1, honoured: false },
      { close: true, seq: 2, honoured: true },
    ]);
    expect(questions()).toHaveLength(0);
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
    await send(second);
    await waitFor(() => expect(shell.phase).toBe("closing"));
    expect(shell.seen[1]).toEqual({ close: true, seq: 2, honoured: true });
    expect(questions()).toHaveLength(0);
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

  it("asks again about the same work once Don't save has stood long enough", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1_000);
    try {
      await pressClose();
      await press("Don't save");
      await seen(1);
      shell.phase = "armed"; // a window that stayed open all the same
      await settle();
      clock.mockReturnValue(1_000 + 4_999);
      await pressClose();
      await seen(2); // just after: the same answer
      expect(questions()).toHaveLength(0);
      shell.phase = "armed";
      await settle();
      clock.mockReturnValue(1_000 + 4_999 + 5_000);
      await pressClose();
      await question(); // later: asked again
      expect(shell.sent).toHaveLength(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("asks again after Cancel, even about the same work", async () => {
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

  it.each(["Don't save", "Save"])("work changed while leaving after %s is asked about, not closed", async (how) => {
    useApp.setState({ saveWorkspace: async () => void useApp.getState().markProjectClean() });
    await pressClose();
    await question();
    autosave.busy = true; // the page is still leaving
    await press(how);
    await waitFor(() => expect(hidden).toBe(1));
    act(() => useApp.getState().markProjectDirty()); // an edit nobody was asked about
    await pressClose();
    await acked(2);
    autosave.busy = false;
    await question();
    expect(shell.sent).toHaveLength(0);
    expect(shell.phase).toBe("held");
    await press("Cancel");
    await seen(1);
    expect(shell.seen).toEqual([{ close: false, seq: 2, honoured: true }]);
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
