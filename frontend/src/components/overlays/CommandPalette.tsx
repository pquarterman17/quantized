// Ported from fermiviewer frontend/src/components/overlays/CommandPalette.tsx.
// ⌘K fuzzy command palette. Curated actions come from App; menu commands are
// published by the MenuBar into the commands store and merged on open.
// Modes by first character (lib/paletteModes): commands (default, or ">"),
// "@" datasets/graphs/results, "?" help topics. Rows: lib/paletteRows. Keys:
// arrows, Home/End, PageUp/Down, Enter runs, Ctrl+Enter runs and stays open,
// Escape closes and gives focus back.
//
// quantized-only divergence from the fermiviewer original: also merges
// GUI_INTERACTION #8's context-action registry entries
// (`lib/paletteContextActions`) for the active dataset / selected annotation
// / selected shape — fermiviewer has no such registry yet; see
// `store/commands.ts`'s MAIN #9 note for the "keep in sync, document
// divergences" precedent this follows.
//
// Bundle diet slice 26 (2026-11-13): App mounts ./CommandPaletteGate.tsx, which
// loads this module on demand and warms it once the shell has mounted. The
// "this component is eager" notes below date from before that; their rules
// were kept unchanged rather than re-derived for a lazy body.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { rankEntities, entityActions } from "../../lib/paletteEntities";
import { menuPaths } from "./paletteMenuPath";
import { parsePaletteQuery } from "../../lib/paletteModes";
import { commandRows, ROW_LIMIT, UNAVAILABLE, RESULTS, type PaletteRow } from "./paletteRows";
import { suggestedIds } from "../../lib/paletteSuggest";
import { loadUsage, recordUse, type UsageMap } from "../../lib/paletteUsage";
import { ownerDoc } from "../../lib/ownDocument";
import { isMenuChrome, lastContentFocus, settleFocus } from "../../lib/focusReturn";
import { mergeSearchable } from "../../commands/hookCommandDocs";
import { PALETTE_LABEL, runAction, useCommands, type Action } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { fixFor } from "../../store/disabledFix";
import { FIX_ID, fixId, paletteFixRows } from "./paletteFixRows";
import { useOpenerCapture } from "./openerCapture";
import { DialogSurface } from "./DialogSurface";
import PaletteOption from "./PaletteOption";
import { useHelpRows } from "./usePaletteHelp";
import { foreignDialog, watchForDialog } from "./paletteStayOpen";

export type { Action };

/** The footer option that reveals or hides the unavailable matches. */
const TOGGLE_ID = "palette.unavailable";
/** The row that lists every command under an empty query. */
const ALL_ID = "palette.all";
const isFooter = (id: string) => id === TOGGLE_ID || id === ALL_ID;
const PAGE = 8;

/** Give focus back to the captured opener. Opened from the menu bar (its Search
 *  box or a menu), or with nothing focused: to where the user was before (UX-022). */
function focusOpener(opener: { readonly current: HTMLElement | null }): void {
  const el = opener.current;
  settleFocus(el && el !== el.ownerDocument.body && !isMenuChrome(el) ? el : lastContentFocus());
}

// The background-`inert` registry every other modal uses (lib/modalInert.ts,
// via the lazy `useDialogFocus`), loaded with `import()`: this component is
// eager and must not pull it into the entry chunk. Kept once loaded, so a
// close can lift the inert synchronously before focus goes back.
let modalInert: typeof import("../../lib/modalInert") | undefined;

export default function CommandPalette({ actions }: { actions: Action[] }) {
  const open = useApp((s) => s.cmdkOpen);
  const setCmdk = useApp((s) => s.setCmdk);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [menuCmds, setMenuCmds] = useState<Action[]>([]);
  // Per-open snapshot: run counts, the clock the ranking boost decays by (fixed,
  // so equal scores never reorder while typing) and the context's suggestions.
  const [session, setSession] = useState<{ usage: UsageMap; now: number; suggested: string[] }>({ usage: {}, now: 0, suggested: [] });
  /** Bumped after Ctrl+Enter, to re-read what can run now. */
  const [ran, setRan] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  /** Stops the watch for a late dialog that a kept-open run started. */
  const unwatch = useRef<() => void>(undefined);
  useEffect(() => {
    if (!open) return;
    return () => unwatch.current?.();
  }, [open]);
  // R2 (PRIMARY_SOFTWARE_AUDIT_PLAN): give focus back to whatever opened the
  // palette. Without it every close dropped focus on <body>, where the global
  // Delete binding removes the active dataset. This is `useOpenerRestore`'s
  // contract, minus its safe-landing fallback: that hook lives in the LAZY
  // `useDialogFocus` seam, which this eager component must not import (see
  // openerCapture.ts). `close` restores EAGERLY — before the input unmounts
  // (useOpenerRestore's doc has the measured reason) and before a run command
  // acts, so a dialog it opens captures the real opener; the effect cleanup is
  // the backstop for a close from anywhere else, and only acts on a dropped focus.
  const opener = useOpenerCapture(open);
  useEffect(() => {
    if (!open) return;
    return () => {
      const active = document.activeElement;
      if (active === null || active === document.body) focusOpener(opener);
    };
  }, [open, opener]);
  // The page behind goes inert while the palette is open (registered a
  // microtask after the commit, before paint). A failed chunk load only costs
  // that: Tab is trapped here and the backdrop takes clicks.
  useLayoutEffect(() => {
    if (!open) return;
    let live = true;
    void import("../../lib/modalInert").then(
      (m) => {
        modalInert = m;
        if (live) m.registerModal(dialogRef);
      },
      () => {},
    );
    return () => {
      live = false;
      modalInert?.releaseModal(dialogRef);
    };
  }, [open]);
  const close = () => {
    // Lift the inert first: focus() into an inert background is refused.
    modalInert?.releaseModal(dialogRef);
    focusOpener(opener);
    setCmdk(false);
  };

  useEffect(() => {
    if (!open) return;
    let live = true;
    setQuery("");
    setCursor(0);
    setShowUnavailable(false);
    setShowAll(false);
    const menu = useCommands.getState().menuCommands;
    setMenuCmds(menu);
    setSession({ usage: loadUsage(), now: Date.now(), suggested: suggestedIds(opener.current) });
    // Context-selection commands (the active dataset / selected annotation
    // / selected shape's registry actions) are computed fresh each open —
    // non-reactive by design, same snapshot discipline as menuCommands. Their
    // registry loads with `import()` (a microtask once cached), which keeps
    // it and the action modules it reaches out of the entry chunk.
    void import("../../lib/paletteContextActions").then(
      (m) => {
        if (live) setMenuCmds([...menu, ...m.contextPaletteActions()]);
      },
      () => {},
    );
    requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      live = false;
    };
  }, [open, opener]);

  const allActions = useMemo(
    () => mergeSearchable(actions, menuCmds),
    [actions, menuCmds],
  );
  const paths = useMemo(() => (open ? menuPaths(allActions) : new Map<string, string>()), [allActions, open]);

  // Why a command cannot run now, with the menu's own reason; read once per
  // open / list change / Ctrl+Enter run rather than per row per render.
  const unavailable = useMemo(() => {
    const out = new Map<string, string>();
    if (!open) return out; // re-read on every open
    void ran; // and after every kept-open (Ctrl+Enter) run
    for (const a of allActions) {
      const off = typeof a.disabled === "function" ? a.disabled() : a.disabled === true;
      if (!off) continue;
      const why = typeof a.disabledReason === "function" ? a.disabledReason() : a.disabledReason;
      out.set(a.id, why ?? "Unavailable right now");
    }
    return out;
  }, [allActions, open, ran]);

  const { mode, text } = parsePaletteQuery(query);
  const entities = useMemo(
    () => (open && mode === "entity" ? entityActions() : []),
    [open, mode],
  );
  const helpRows = useHelpRows(mode === "help" && open, text, allActions);

  const { rows, hidden, truncated } = useMemo(() => {
    if (mode === "command") {
      const found = commandRows({
        actions: allActions,
        query: text,
        usage: session.usage,
        now: session.now,
        suggested: session.suggested,
        isOff: (id) => unavailable.has(id),
        showUnavailable,
        showAll,
      });
      const list: PaletteRow[] = [...found.rows, ...paletteFixRows(found.rows, unavailable)];
      if (found.more) list.push({ a: { id: ALL_ID, group: "More", label: "All commands — show", run: () => setShowAll(true) }, hits: [], group: "More" });
      if (found.unavailable > 0) {
        const label = `${found.unavailable} unavailable — ${showUnavailable ? "hide" : "show"}`;
        const toggle: Action = { id: TOGGLE_ID, group: UNAVAILABLE, label, run: () => setShowUnavailable((v) => !v) };
        list.push({ a: toggle, hits: [], group: showUnavailable ? UNAVAILABLE : "More" });
      }
      return { rows: list, hidden: found.unavailable, truncated: found.truncated };
    }
    const found =
      mode === "entity"
        ? rankEntities(entities, text).map((a) => ({ a, hits: [] as number[], group: a.group }))
        : helpRows;
    // Grouped by kind, groups in the order their best match appears.
    const groups = new Map<string, PaletteRow[]>();
    for (const r of found) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
    const list = [...groups.values()].flat();
    return { rows: list.slice(0, ROW_LIMIT), hidden: 0, truncated: Math.max(0, list.length - ROW_LIMIT) };
  }, [mode, text, allActions, session, unavailable, showUnavailable, showAll, entities, helpRows]);

  const at = Math.min(cursor, Math.max(0, rows.length - 1));
  const activeRow = rows[at];
  useLayoutEffect(() => {
    if (open) ownerDoc(dialogRef.current).getElementById(`${listId}-${at}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, at, listId, rows]);

  if (!open) return null;

  const run = (a: Action, keepOpen: boolean) => {
    if (isFooter(a.id)) return a.run();
    if (unavailable.has(a.id)) {
      // Nothing runs: the selection moves to the row that fixes it, if one does.
      const fix = fixFor(unavailable.get(a.id));
      const to = fix ? rows.findIndex((r) => r.a.id === fixId(fix)) : -1;
      return to < 0 ? undefined : setCursor(to);
    }
    if (!keepOpen) close();
    else {
      // The command must see the opener focused, as after a normal run.
      modalInert?.releaseModal(dialogRef);
      focusOpener(opener);
    }
    if (!a.perEntity && !a.id.startsWith("help.")) recordUse(a.id);
    // P3.4 slice 2: routes through the shared chokepoint so an async
    // command (every File-menu export) registers an in-flight signal
    // StatusBar can show instead of firing untracked.
    runAction(a);
    if (keepOpen) requestAnimationFrame(resume);
  };

  /** After Ctrl+Enter: take the keyboard back, unless the command opened a dialog. */
  const resume = () => {
    const mine = dialogRef.current;
    if (foreignDialog(mine)) return setCmdk(false);
    unwatch.current?.();
    unwatch.current = watchForDialog(mine, () => {
      // Not `close`: the dialog has the keyboard now, so focus is left where it is.
      modalInert?.releaseModal(dialogRef);
      setCmdk(false);
    });
    modalInert?.registerModal(dialogRef);
    inputRef.current?.focus();
    setRan((n) => n + 1);
  };

  const move = (to: number) => setCursor(Math.max(0, Math.min(rows.length - 1, to)));

  const onKey = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + PAGE, PageUp: at - PAGE, Home: 0, End: rows.length - 1 };
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key in steps) {
      e.preventDefault();
      move(steps[e.key]);
    } else if (e.key === "Enter" && activeRow) {
      // Consume the key: the command may open a dialog that focuses a button
      // before this key's keypress fires, and the browser would then "click"
      // that button (Plot > Break y-axis... landed on the dialog's X tab).
      e.preventDefault();
      // Not on key repeat: held Ctrl+Enter would run the command 30 times a second.
      if (!e.repeat) run(activeRow.a, e.ctrlKey || e.metaKey);
    } else if (e.key === "Tab") {
      // The input is the palette's only Tab stop, so trapping Tab means
      // staying put rather than walking into the page behind the backdrop.
      e.preventDefault();
    }
    e.stopPropagation();
  };

  // Consecutive rows of one group form a labelled `group` (the header is its
  // name, not an option); rows are built grouped, so each header appears once.
  const runs: (PaletteRow & { i: number })[][] = [];
  rows.forEach((x, i) => {
    if (x.group !== rows[i - 1]?.group) runs.push([]);
    runs[runs.length - 1].push({ ...x, i });
  });
  const count = rows.filter((r) => !isFooter(r.a.id) && !r.a.id.startsWith(FIX_ID)).length;

  return (
    <DialogSurface>
    <div
      className="qz-overlay-backdrop"
      // preventDefault: the click's default focus move would otherwise land
      // on <body> after `close` has already put focus back on the opener.
      onMouseDown={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {/* A headingless dialog, so named by aria-label; the input is an
          ARIA 1.2 combobox driving the listbox by aria-activedescendant. */}
      <div
        ref={dialogRef}
        className="qzk-glass qz-cmdk qz-cmdk-commands"
        role="dialog"
        aria-label={PALETTE_LABEL.replace("…", "")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="qz-cmdk-input"
          placeholder="Type a command…"
          role="combobox"
          aria-label="Command"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeRow ? `${listId}-${at}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={onKey}
        />
        <div className="qz-cmdk-list" id={listId} role="listbox" aria-label="Commands">
          {rows.length === 0 && (
            <div className="qz-cmdk-empty">{mode === "entity" ? "No matching datasets, graphs or results" : mode === "help" ? "No matching topics" : "No matching commands"}</div>
          )}
          {runs.map((grp) => (
            <div key={grp[0].group} role="group" aria-labelledby={`${listId}-g${grp[0].i}`}>
              <div
                id={`${listId}-g${grp[0].i}`}
                className={grp[0].group === RESULTS || grp[0].group === "More" ? "qz-sr-only" : "qz-cmdk-group"}
                role="presentation"
              >
                {grp[0].group}
              </div>
              {grp.map(({ a, hits, i }) => (
                <PaletteOption
                  key={a.id}
                  id={`${listId}-${i}`}
                  a={a}
                  hits={hits}
                  path={mode === "command" && !isFooter(a.id) ? paths.get(a.id) : undefined}
                  reason={unavailable.get(a.id)}
                  active={i === at}
                  onHover={() => setCursor(i)}
                  onPick={(keepOpen) => run(a, keepOpen)}
                />
              ))}
            </div>
          ))}
          {truncated > 0 && <div className="qz-cmdk-more" role="presentation">{truncated} more — keep typing</div>}
        </div>
        <div className="qz-sr-only" role="status">{text ? `${count + truncated} results${hidden && !showUnavailable ? `, ${hidden} unavailable` : ""}` : ""}</div>
        <div className="qz-cmdk-hints" aria-hidden="true">
          <span><kbd>Enter</kbd> run</span>
          <span><kbd>Ctrl Enter</kbd> run, stay open</span>
          <span><kbd>@</kbd> data and graphs</span>
          <span><kbd>?</kbd> help</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
    </DialogSurface>
  );
}
