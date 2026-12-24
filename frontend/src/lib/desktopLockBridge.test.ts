// PR I2's filesystem project lock (P0-3/P1-1) — raw wire calls onto
// `quantized/desktop_bridge.py`'s `project_lock_*` js_api methods. Split
// out of desktopBridge.test.ts alongside the module itself once
// `desktopBridge.ts` neared the repo's general 500-line `.ts` ceiling
// (architecture.test.ts's RSM_CUTS_PLAN #20 guard).

import { beforeAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { SHELL_KINDS, setShellOf, type ShellKind } from "../test/shellImpls";

import {
  acquireProjectLock,
  readProjectLock,
  refreshProjectLock,
  releaseProjectLock,
  takeOverProjectLock,
} from "./desktopLockBridge";

interface FakeApi {
  project_lock_acquire?: (path: string) => Promise<Record<string, unknown>>;
  project_lock_read?: (path: string) => Promise<Record<string, unknown>>;
  project_lock_refresh?: (path: string, token: string) => Promise<Record<string, unknown>>;
  project_lock_takeover?: (path: string, expectedToken: string) => Promise<Record<string, unknown>>;
  project_lock_release?: (path: string, token: string) => Promise<Record<string, unknown>>;
}

let shell: ShellKind = "pywebview";
const setShell = (api: FakeApi | null): void => setShellOf(shell, api);

beforeEach(() => setShell(null));
afterEach(() => setShell(null));

const wireRecord = {
  token: "tok-1",
  instanceId: "inst-1",
  hostname: "box",
  pid: 4242,
  acquiredAt: 1000,
  heartbeatAt: 1000,
};

// Every spec below runs against both shells (test/shellImpls.ts).
describe.each(SHELL_KINDS)("%s shell", (kind) => {
beforeAll(() => {
  shell = kind;
});

describe("acquireProjectLock", () => {
  it("returns null with no bridge", async () => {
    expect(await acquireProjectLock("/p/w.dwk")).toBeNull();
  });

  it("parses a successful acquisition", async () => {
    setShell({ project_lock_acquire: async () => ({ acquired: true, record: wireRecord }) });
    const out = await acquireProjectLock("/p/w.dwk");
    expect(out).toEqual({ ok: true, record: wireRecord, unverifiable: false, contended: false });
  });

  it("reports a refusal with the CURRENT (other) record", async () => {
    setShell({ project_lock_acquire: async () => ({ acquired: false, record: wireRecord }) });
    const out = await acquireProjectLock("/p/w.dwk");
    expect(out?.ok).toBe(false);
    expect(out?.record).toEqual(wireRecord);
  });

  it("surfaces unverifiable rather than guessing", async () => {
    setShell({ project_lock_acquire: async () => ({ acquired: false, unverifiable: true, error: "corrupt" }) });
    const out = await acquireProjectLock("/p/w.dwk");
    expect(out?.unverifiable).toBe(true);
    expect(out?.record).toBeNull();
  });

  it("never throws — a bridge exception is reported as no bridge", async () => {
    setShell({
      project_lock_acquire: async () => {
        throw new Error("boom");
      },
    });
    expect(await acquireProjectLock("/p/w.dwk")).toBeNull();
  });

  // R4 (post-sprint independent review): a MALFORMED response resolves
  // (no throw) but is not even a plausible outcome shape — `isPlausibleOutcome`'s
  // guard is what catches this; without it, `bool(out.acquired)` etc. would
  // silently coerce a garbage response into a coherent-looking
  // `{ok:false, record:null, unverifiable:false}`.
  it("a malformed (non-object) response is reported as no bridge, not coerced into a false answer", async () => {
    setShell({ project_lock_acquire: async () => "garbage" as unknown as Record<string, unknown> });
    expect(await acquireProjectLock("/p/w.dwk")).toBeNull();
  });

  // F2 (code review follow-up, R4): `typeof [] === "object"` — an ARRAY
  // response is a distinct malformed shape from "not an object at all" and
  // was NOT rejected before this fix, despite this module's own header
  // already (incorrectly) claiming it was. An accepted array coerces into
  // `{ok:false, unverifiable:false}` — a DEFINITE (non-unverifiable)
  // refusal — which is exactly the original R4 bug (openProject reporting
  // "unlocked"/writable) via a different vector, at the OPEN call path.
  it("an ARRAY response is treated as no bridge (open call path), never coerced into a definite refusal", async () => {
    setShell({ project_lock_acquire: async () => [] as unknown as Record<string, unknown> });
    expect(await acquireProjectLock("/p/w.dwk")).toBeNull();
  });

  // F3 (code review round 3): a NON-NULL wire record that fails to parse
  // (missing token/instanceId — a version-skew class of bug) is NOT the
  // same as "no record at all" — the backend HAS a lock file, it just
  // couldn't be read reliably. Without this, it collapses to
  // `{record: null, unverifiable: false}`, indistinguishable from a
  // genuinely unlocked path, and `openProject` would report `readOnly:
  // false` without ever having acquired anything.
  it("a present-but-unparseable record (missing required fields) is flagged unverifiable, never treated as no record", async () => {
    setShell({ project_lock_acquire: async () => ({ acquired: true, record: { hostname: "box", pid: 4242 } }) });
    const out = await acquireProjectLock("/p/w.dwk");
    expect(out?.unverifiable).toBe(true);
    expect(out?.record).toBeNull();
  });
});

describe("readProjectLock", () => {
  it("returns null with no bridge", async () => {
    expect(await readProjectLock("/p/w.dwk")).toBeNull();
  });

  it("reports no record for an unlocked path, with ok always false", async () => {
    setShell({ project_lock_read: async () => ({ acquired: null, record: null }) });
    const out = await readProjectLock("/p/w.dwk");
    expect(out).toEqual({ ok: false, record: null, unverifiable: false });
  });

  it("reports the current holder with no side effect", async () => {
    setShell({ project_lock_read: async () => ({ acquired: null, record: wireRecord }) });
    const out = await readProjectLock("/p/w.dwk");
    expect(out?.record).toEqual(wireRecord);
  });

  // F3 (code review round 3), at the actual OPEN path this bug reaches
  // `openProject` through: a present-but-unparseable record read must
  // fail closed, never silently report "unlocked".
  it("a present-but-unparseable record is flagged unverifiable, never treated as no record", async () => {
    setShell({ project_lock_read: async () => ({ acquired: null, record: { hostname: "box" } }) });
    const out = await readProjectLock("/p/w.dwk");
    expect(out?.unverifiable).toBe(true);
    expect(out?.record).toBeNull();
  });
});

describe("refreshProjectLock", () => {
  it("returns null with no bridge", async () => {
    expect(await refreshProjectLock("/p/w.dwk", "tok")).toBeNull();
  });

  it("reports a successful heartbeat", async () => {
    setShell({ project_lock_refresh: async () => ({ refreshed: true, record: wireRecord }) });
    const out = await refreshProjectLock("/p/w.dwk", "tok-1");
    expect(out).toEqual({ ok: true, record: wireRecord, unverifiable: false, contended: false });
  });

  it("reports a token-mismatch refusal", async () => {
    const other = { ...wireRecord, token: "someone-else" };
    setShell({ project_lock_refresh: async () => ({ refreshed: false, record: other }) });
    const out = await refreshProjectLock("/p/w.dwk", "tok-1");
    expect(out?.ok).toBe(false);
    expect(out?.record).toEqual(other);
  });

  // F2 (code review follow-up, R4): the SAME array-coercion gap, but at
  // the HEARTBEAT call path — an accepted `[]` here would bypass
  // `store/projectLock.ts`'s `heartbeat()` unverifiable-streak logic
  // entirely (it would read as a DEFINITE loss, demoting immediately
  // instead of tolerating a transient miss) rather than merely
  // misclassifying `openProject`.
  it("an ARRAY response is treated as no bridge (heartbeat call path), never coerced into a definite loss", async () => {
    setShell({ project_lock_refresh: async () => [] as unknown as Record<string, unknown> });
    expect(await refreshProjectLock("/p/w.dwk", "tok-1")).toBeNull();
  });

  // F3 (code review round 3): same fix, heartbeat call path — a
  // present-but-unparseable record must count as unverifiable (a
  // tolerated miss toward the demotion streak), never as a genuine
  // "nothing holds this lock" that store/projectLock.ts's `heartbeat()`
  // would otherwise treat as a definite loss.
  it("a present-but-unparseable record is flagged unverifiable, never a definite loss", async () => {
    setShell({ project_lock_refresh: async () => ({ refreshed: false, record: { hostname: "box" } }) });
    const out = await refreshProjectLock("/p/w.dwk", "tok-1");
    expect(out?.unverifiable).toBe(true);
    expect(out?.record).toBeNull();
  });
});

describe("takeOverProjectLock", () => {
  it("returns null with no bridge", async () => {
    expect(await takeOverProjectLock("/p/w.dwk", "expected")).toBeNull();
  });

  it("reports a successful takeover with a fresh record", async () => {
    setShell({ project_lock_takeover: async () => ({ acquired: true, record: wireRecord }) });
    const out = await takeOverProjectLock("/p/w.dwk", "expected");
    expect(out).toEqual({ ok: true, record: wireRecord, unverifiable: false, contended: false });
  });

  it("reports a refusal when the expected token no longer matches", async () => {
    setShell({ project_lock_takeover: async () => ({ acquired: false, record: wireRecord }) });
    const out = await takeOverProjectLock("/p/w.dwk", "stale-expectation");
    expect(out?.ok).toBe(false);
  });
});

describe("releaseProjectLock", () => {
  it("returns false with no bridge", async () => {
    expect(await releaseProjectLock("/p/w.dwk", "tok")).toBe(false);
  });

  it("returns true on a successful release", async () => {
    setShell({ project_lock_release: async () => ({ released: true }) });
    expect(await releaseProjectLock("/p/w.dwk", "tok")).toBe(true);
  });

  it("returns false on a token mismatch or a provider-side failure — never throws", async () => {
    setShell({ project_lock_release: async () => ({ released: false, error: "token mismatch" }) });
    expect(await releaseProjectLock("/p/w.dwk", "wrong")).toBe(false);
  });
});
});
