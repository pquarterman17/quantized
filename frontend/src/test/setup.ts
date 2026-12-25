import { afterEach, beforeAll, expect } from "vitest";

import { monospaceEstimate, setLabelMeasurer } from "../components/Stage/statLabelMetrics";

// Files that need no DOM run in vitest's `node` environment (see the `unit`
// project in vite.config.ts): creating a jsdom environment per file is the
// single largest cost of the suite. Everything DOM-shaped below is gated on
// `window` so one setup file serves both environments, and the heavy imports
// (Testing Library, jsdom, the canvas backend) load only when there is a DOM
// to install them into.
const hasDom = typeof window !== "undefined";

// The full suite creates more than 1,100 isolated jsdom environments in
// parallel. Under that scheduler load, a healthy lazy import or worker-backed
// preview can exceed Testing Library's 1 s polling default even though the
// same interaction finishes in milliseconds alone. Keep assertions strict,
// but give async DOM queries the same contention allowance as Vitest's
// existing 20 s per-test ceiling.
if (hasDom) {
  await import("@testing-library/jest-dom/vitest");
  // A button that gives a reason stays focusable: it is `aria-disabled`, not
  // `disabled` (primitives/buttonState.tsx). Assistive tech calls that disabled,
  // so these matchers do too -- which also keeps `not.toBeDisabled()` meaningful.
  // Only for the primitives, whose `data-blocked` says the click is guarded: any
  // other `aria-disabled` element may still act, so assert that attribute itself.
  const blocked = (el: Element) => el.matches(":disabled") || el.matches('[data-blocked][aria-disabled="true"]');
  const match = (pass: boolean, name: string) => ({ pass, message: () => `${name}: element is ${pass ? "" : "not "}matched` });
  expect.extend({
    toBeDisabled(el: Element) {
      const fieldset = el.closest("fieldset[disabled]") !== null;
      return match(blocked(el) || fieldset, "toBeDisabled");
    },
    toBeEnabled(el: Element) {
      return match(!blocked(el) && el.closest("fieldset[disabled]") === null, "toBeEnabled");
    },
  });
  const { cleanup, configure } = await import("@testing-library/react");
  configure({ asyncUtilTimeout: 5_000 });
  // `globals` is off in the vitest config, so RTL's automatic afterEach
  // cleanup doesn't register itself. Unmount rendered components/hooks
  // between tests so a prior test's lingering store subscriptions can't
  // intercept a later test's state changes (otherwise renderHook instances
  // accumulate within a file).
  afterEach(() => {
    cleanup();
  });
}

// Slice actions whose bodies load on demand (store/lazyActions.ts, bundle diet
// slice 32): the app warms them when the lazy surface that calls them mounts,
// so a spec warms them here, after its own imports and mocks are in place, and
// reads an action's effect synchronously as it always did. A spec of the cold
// path resets its slice first (`resetCellEditForTests`).
//
// OPT-OUT: a file named `*.cold.test.ts(x)` is the cold/failed-load spec of
// such a slice and starts with nothing warmed, so it observes the first load.
beforeAll(async () => {
  if (/\.cold\.test\.tsx?$/.test(expect.getState().testPath ?? "")) return;
  await (await import("../store/lazyActions")).warmAllLazyActions();
});

// @napi-rs/canvas gives jsdom a REAL `measureText`, in whatever monospace font
// this machine resolves — the Stat Stage's label metrics would then differ
// per machine. Pin the count-based estimate so the axis layout tests pin
// numbers; a test that wants to measure installs its own (see the module).
setLabelMeasurer(monospaceEstimate);

// jsdom has no `Path2D`. Its canvas backend (@napi-rs/canvas, jsdom 31's
// peer; node-canvas before it) validates what `ctx.clip(path)` receives and
// throws on anything that is not ITS Path2D, whereas node-canvas silently
// ignored the argument, so a test stubbing a no-op `Path2D` class used to
// "work" only because nothing checked. Install the real one globally, as every
// browser has it; the many `g.Path2D ??= class {...}` stubs then stay unused,
// and a test that must RECORD path calls extends it.
if (hasDom && !("Path2D" in globalThis)) {
  const { Path2D: NapiPath2D } = await import("@napi-rs/canvas");
  Object.defineProperty(globalThis, "Path2D", { value: NapiPath2D, configurable: true, writable: true });
}

// Node 20+ ships its OWN `localStorage` global (experimental, file-backed).
// It is an own accessor on globalThis, so vitest's jsdom environment skips
// installing jsdom's Storage over it — and Node's getter returns `undefined`
// unless the process was started with `--localstorage-file`. The result on a
// default Homebrew Node 26 is that `localStorage` is undefined in EVERY test,
// failing 176 of them across 22 files (2026-07-29) with a message
// ("Cannot read properties of undefined") that names neither Node nor the
// flag. CI didn't catch it because CI runs Node 22, where the global isn't
// exposed yet — the classic shape of a bug that only bites fresh checkouts.
//
// Restoring a real jsdom Storage keeps the suite honest on any Node instead
// of merely asking developers to downgrade (.nvmrc pins 22 for exactly that
// reason — belt and braces, not a substitute). A throwaway JSDOM is the
// cheapest way to get genuine Storage semantics — quota events, key
// coercion, `length`/`key()` — rather than a hand-rolled Map that would
// drift from what the browser and CI actually do. setupFiles run once per
// test FILE, so each file gets its own isolated storage, which is what the
// `localStorage.clear()` in the affected suites' beforeEach already assumes.
if (hasDom && globalThis.localStorage === undefined) {
  const { JSDOM } = await import("jsdom");
  const { localStorage } = new JSDOM("", { url: "http://localhost/" }).window;
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorage,
    configurable: true,
    writable: true,
  });
}

// Owner decision 2026-11-26: the window layout is the app's default, but most of the suite was written
// against the classic stage (side-column tool windows, stage tabs, the Inspector), and those tests keep
// that coverage by opting into the classic layout explicitly: an explicit classic choice
// (store/prefs.ts LAYOUT_MODE_KEY) in this file's storage, which the store reads when it boots. The
// window layout's own tests switch it on through the store. A test of what a fresh profile gets clears
// localStorage and calls loadPrefs() (store/prefs.layoutDefault.test.ts).
if (hasDom) {
  try {
    localStorage.setItem("qz.prefs", JSON.stringify({ layoutModeV2: "classic" }));
  } catch {
    /* storage blocked: the store boots with the default */
  }
}

// jsdom 31.3 added `window.matchMedia` and its OS is LIGHT: "(prefers-color-scheme: light)" matches. Before, there was no
// matchMedia and `systemTheme()` fell back to dark, so a fresh store booted dark and every test of the plot colours, the
// theme tokens and the default look was written against dark (46 tests in 13 files failed on 31.3 for this one reason).
// Put the test OS back in dark mode and leave every other query to jsdom's own answer. A test of the light OS stubs
// `window.matchMedia` itself (store/themeMode.test.ts), which replaces this wrapper.
if (hasDom && typeof window.matchMedia === "function") {
  const native = window.matchMedia.bind(window);
  window.matchMedia = ((query: string) => {
    const mq = native(query);
    if (!/prefers-color-scheme:\s*light/.test(query)) return mq;
    return new Proxy(mq, { get: (t, k) => (k === "matches" ? false : Reflect.get(t, k, t) instanceof Function ? (Reflect.get(t, k, t) as (...a: unknown[]) => unknown).bind(t) : Reflect.get(t, k, t)) });
  }) as typeof window.matchMedia;
}

// jsdom 31.3 made pointer capture strict, as every browser is: setPointerCapture / releasePointerCapture throw NotFoundError
// for a pointer id that is not active. A synthetic `fireEvent.pointerDown` never makes a pointer active, so each drag test
// of a handle that captures the pointer died in the handler. Tolerate that one error here and keep every other (a missing
// element, a wrong type) loud; real Chromium holds the strict behaviour in e2e/.
if (hasDom) {
  for (const name of ["setPointerCapture", "releasePointerCapture"] as const) {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the element as `this` below
    const native = Element.prototype[name];
    if (typeof native !== "function") continue;
    Element.prototype[name] = function (this: Element, id: number) {
      try {
        native.call(this, id);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
      }
    };
  }
}

// jsdom (30) implements no `inert` at all — measured 2026-09-25: the
// property is absent from HTMLElement.prototype and `focus()` still lands
// inside an inert subtree. Every engine the SPA ships to has it (R12, see
// lib/modalInert.ts), and modalInert picks its `aria-hidden` fallback by
// feature-detecting the PROPERTY. Reflect it here so the unit suite takes the
// path real users take; this adds the reflection only, none of the behaviour,
// which e2e/specs/modal-inert.spec.ts pins in real Chromium instead. The one
// test of the fallback deletes this for its own duration.
if (hasDom && !("inert" in HTMLElement.prototype)) {
  Object.defineProperty(HTMLElement.prototype, "inert", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("inert");
    },
    set(this: HTMLElement, v: boolean) {
      this.toggleAttribute("inert", Boolean(v));
    },
  });
}
