// The one footer of every tool window: Reset on the far left, secondary
// actions, then exactly one primary (the tool's verb) on the far right, with
// the reason printed beside it when it cannot run. It also owns the tool's run
// keys: Enter in a field and Ctrl/⌘+Enter anywhere in the window run the
// primary -- except a plain Enter inside a `data-enter="block"` group (settings
// with their own run, e.g. peak finding), which presses the group's
// `data-enter-action` button. A run shows elapsed time, cannot be submitted twice, and offers
// Cancel when the work can be cancelled. Sticky at the bottom of the window.

import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { ownerDoc } from "../../lib/ownDocument";
import { SurfaceDoc } from "../../lib/surfaceDoc";
import { Button } from "../primitives";
import { setFooterRun } from "./toolFooterRegistry";
import "./toolFooter.css";

export interface ToolPrimary {
  /** The tool's verb: "Fit", "Find peaks", "Run test". */
  label: string;
  run: () => void;
  /** Why it cannot run now (null/"" = it can). */
  disabledReason?: string | null;
  /** The reason already printed beside its field: not repeated in the footer. */
  shownReason?: string | null;
  busy?: boolean;
  /** Shown while busy; default `<label>…`. */
  busyLabel?: string;
  /** Stops a running job; a Cancel button appears while busy. */
  cancel?: () => void;
  title?: string;
}

const WINDOW = "[data-wl-window], [data-tool-window]";
/** Controls that already act on a plain Enter (or need it). */
const OWN_ENTER = "button, a[href], textarea, [contenteditable=true], [role=tab], [role=button], [role=menuitem], [role=option], [role=combobox], [role=listbox], summary, [data-enter=own]";
/** Where a plain Enter runs the primary: a dropdown or a typed field, never a checkbox, radio or slider. */
const ENTER_FIELD = "select, input:not([type]), input[type=text], input[type=number], input[type=search]";

function useElapsed(running: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [running]);
  return seconds;
}

export default function ToolFooter({ primary, reset, live = false, status, children }: {
  primary?: ToolPrimary;
  reset?: { run: () => void; label?: string; disabled?: boolean };
  /** A live tool (it recomputes as you edit) has no primary; say so. */
  live?: boolean;
  status?: ReactNode;
  /** Secondary actions, left of the primary. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const busy = primary?.busy ?? false;
  const why = busy ? null : primary?.disabledReason || null;
  const printed = why && why !== primary?.shownReason ? why : null;
  const seconds = useElapsed(busy);
  const latest = useRef(primary);
  useLayoutEffect(() => {
    latest.current = primary;
  });
  const hadFocus = useRef(false);
  // The pop-out window this tool is shown in (null = the main window). The tool's
  // nodes move between documents without a remount, so the listener follows this.
  const surface = useContext(SurfaceDoc);

  const run = (p: ToolPrimary | undefined) => {
    if (!p || p.busy || p.disabledReason) return;
    hadFocus.current = !!ref.current?.contains(ref.current.ownerDocument.activeElement);
    p.run();
  };
  const runRef = useRef(run);
  useLayoutEffect(() => {
    runRef.current = run;
  });

  // Focus stays on the primary after a run (disabling it drops focus to <body>).
  useEffect(() => {
    if (busy || !hadFocus.current) return;
    hadFocus.current = false;
    const el = ref.current;
    if (el && el.ownerDocument.activeElement === el.ownerDocument.body) el.querySelector<HTMLElement>("[data-tool-primary]")?.focus({ preventScroll: true });
  }, [busy]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return setFooterRun(el, () => (latest.current?.busy ? { cancel: latest.current.cancel } : undefined));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Not el.ownerDocument: on the way back from a pop-out the node is adopted a commit later.
    const doc = surface ?? ownerDoc();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.shiftKey) return;
      const at = e.target as Element | null;
      // Read at key time: the window adopts this node wherever it is docked or floating.
      const own = el.closest(WINDOW) ?? el.parentElement;
      if (!at?.closest || !own || !own.contains(at) || el.closest("[hidden]")) return;
      if (!(e.ctrlKey || e.metaKey) && (at.closest(OWN_ENTER) || !at.matches(ENTER_FIELD))) return;
      e.preventDefault();
      const block = e.ctrlKey || e.metaKey ? null : at.closest("[data-enter=block]");
      // After the field's own Enter handling has committed its value.
      setTimeout(() => {
        if (block) block.querySelector<HTMLButtonElement>("[data-enter-action]")?.click();
        else runRef.current(latest.current);
      }, 0);
    };
    doc.addEventListener("keydown", onKey);
    return () => doc.removeEventListener("keydown", onKey);
  }, [surface]);

  return (
    <div ref={ref} className="qz-tool-footer" data-tool-footer="">
      {(status || printed) && (
        <div className="qz-tool-status">
          {status}
          {printed && <span className="qz-tool-why" role="status">{printed}</span>}
        </div>
      )}
      <div className="qz-tool-actions">
        {reset && (
          <Button size="sm" variant="ghost" className="qz-tool-reset" disabled={busy || reset.disabled} onClick={reset.run}>
            {reset.label ?? "Reset to defaults"}
          </Button>
        )}
        <span className="qz-tool-gap" />
        {children}
        {busy && primary?.cancel && <Button size="sm" onClick={primary.cancel}>Cancel</Button>}
        {live && <span className="qz-tool-live" title="Recomputes as you edit.">Live</span>}
        {primary && (
          <Button
            variant="primary"
            data-tool-primary=""
            aria-busy={busy || undefined}
            disabled={busy || Boolean(why)}
            title={why ?? primary.title}
            onClick={() => run(primary)}
          >
            {busy && <span className="qz-tool-spin" aria-hidden="true" />}
            {busy ? (primary.busyLabel ?? `${primary.label}…`) : primary.label}
            {busy && seconds > 0 && <span className="qz-tool-elapsed" aria-hidden="true">{seconds} s</span>}
          </Button>
        )}
      </div>
    </div>
  );
}
