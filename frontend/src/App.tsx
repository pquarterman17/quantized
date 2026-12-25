// Desktop shell: TitleBar / MenuBar / (Library · Stage · Inspector) / StatusBar
// CSS grid (qzk-app). A thin composition root (MAIN_PLAN #1): the curated
// command registry lives in appCommands.ts, the global keymap in
// useGlobalShortcuts.ts, and the overlay/workshop mounts in AppOverlays.tsx.

import { useEffect, useRef, useState, type CSSProperties } from "react";

import AppOverlays from "./AppOverlays";
import Library from "./components/Library/Library";
import MenuBar from "./components/Shell/MenuBar";
import StatusBar from "./components/Shell/StatusBar";
import TitleBar from "./components/Shell/TitleBar";
import WorkspaceErrorBoundary from "./components/Shell/WorkspaceErrorBoundary";
import { usePanelLayout } from "./components/Shell/usePanelLayout";
import { LibraryWorkspace, QuickFigureBuilderWorkspace } from "./components/Shell/workspaceSeams";
import Stage from "./components/Stage/Stage";
import CommandPalette from "./components/overlays/CommandPaletteGate";
import type { Action } from "./store/commands";
import { buildCoreActions } from "./appCommandsCore";
import { appRootFocusProps } from "./lib/appRoot";
import { health } from "./lib/api";
import { lazyRegion } from "./lib/lazyRegion";
import { onDemand } from "./lib/onDemand";
import { onLoadFailure, runLazy } from "./lib/runLazy";
import { panelPrefsSlot } from "./lib/panelPrefs";
import { hasDesktopShell } from "./lib/desktopBridge";
import {
  loadLibraryViewMode,
  saveLibraryViewMode,
  type LibraryViewMode,
} from "./lib/libraryViewPrefs";
import { BACKEND_UNREACHABLE, recordBackendHealth } from "./store/backendHealth";
import { useProjectLock } from "./store/projectLock";
import { toast } from "./store/toasts";
import { usePanelOverlay } from "./store/panelLayout";
import { dockColumnWidth, refreshToolDock, useToolDock } from "./store/toolDock";
import { useApp } from "./store/useApp";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useProjectLockHeartbeat } from "./useProjectLockHeartbeat";
import {
  engageBrowserAutosaveLock,
  installBrowserAutosaveReengage,
  useWorkspaceAutosave,
} from "./useWorkspaceAutosave";

// E-c1 bundle pass: ~45 kB of Inspector cards off the pre-paint parse path.
// The fallback keeps the grid column (same root class) so nothing shifts
// while the chunk loads; the cards fill in immediately after first paint.
const Inspector = lazyRegion(
  () => import("./components/Inspector/Inspector"),
  "Format panel",
  <aside className="qzk-inspector" />,
);

// UX-D: window-wide file drop. Lazy so its listeners cost the eager bundle
// ~nothing; they attach milliseconds after first paint.
const TechniqueBanner = lazyRegion<object>(() => import("./components/Shell/TechniqueBanner"), "What is this?", null);
const WindowFileDrop = lazyRegion(() => import("./components/Shell/WindowFileDrop"), "File drop");

// WORKSPACE_LAYOUT_PLAN P1: the dockable-window host replaces Stage + Inspector
// in windows mode only, so classic users never fetch it.
const LayoutHost = lazyRegion(() => import("./components/workshops/windowlayout/LayoutHost"), "Window layout");
// The Action bar while a full-workspace view replaces the windows: the same bar, in the same chunk, with no target.
const IdleActionBar = lazyRegion<object>(() => import("./components/workshops/windowlayout/LayoutHost").then((m) => ({ default: m.IdleActionBar })), "Action bar");

// The strips a collapsed panel leaves, and the Esc / click-away handling of a drop-over: both only
// matter once a panel is a strip or dropped over the plot, so neither is in the eager bundle.
const PanelStrip = lazyRegion(() => import("./components/Shell/PanelStrips"), "Side panels", null);
const PanelOverlayDismiss = lazyRegion(() => import("./components/Shell/PanelOverlayDismiss"), "Side panels", null);

// The full curated list (adds the Analyze group); loaded once, right after mount.
const fullCommands = onDemand(() => import("./appCommands"));

export default function App() {
  const leftCollapsed = useApp((s) => s.leftCollapsed);
  const rightCollapsed = useApp((s) => s.rightCollapsed);
  const windowsMode = useApp((s) => s.layoutMode === "windows");
  const hasData = useApp((s) => s.datasets.length > 0);
  // UX-F: a docked analysis window takes the Inspector's column (store/toolDock.ts).
  const dock = useToolDock();
  const setStatus = useApp((s) => s.setStatus);
  const setCmdk = useApp((s) => s.setCmdk);
  const quickFigureBuilderDatasetId = useApp((s) => s.quickFigureBuilderDatasetId);
  const workspaceResetKey = useApp((s) => `${s.datasets.length}:${s.focusedWindowId}:${s.activeId ?? "empty"}`);
  const [libraryViewMode, setLibraryViewMode] = useState<LibraryViewMode>(loadLibraryViewMode);
  const previousBrowseMode = useRef<Exclude<LibraryViewMode, "tiles">>(
    libraryViewMode === "details" ? "details" : "tree",
  );

  const changeLibraryViewMode = (next: LibraryViewMode): void => {
    if (next !== "tiles") previousBrowseMode.current = next;
    saveLibraryViewMode(next);
    setLibraryViewMode(next);
  };

  const closeLibraryWorkspace = (): void => {
    // Returning to the plot is also a renderer transition back to the last
    // compact browse mode; scientific/plot state is untouched.
    changeLibraryViewMode(previousBrowseMode.current);
  };

  useEffect(() => {
    // P3.4 review round (2026-09-14): also cache the identity for
    // `store/backendHealth.ts` — the diagnostics bundle reads it back
    // synchronously at click time instead of re-probing `/api/health` itself.
    health()
      .then((info) => {
        // Guard the recorded shape at the boundary rather than trusting
        // `lib/api.ts`'s `as`-cast response type (P3.4 review round, finding
        // 1): a hostile or buggy backend can answer with `app`/`version` of
        // any JSON type, and `BackendIdentity` promises callers a real
        // `string | null`. `sanitizeServerString` in `lib/diagnostics.ts`
        // now also coerces defensively, but recording `null` for a
        // non-string here keeps `BackendInfo` honest at its source instead
        // of relying on that second layer alone.
        recordBackendHealth({
          reachable: true,
          app: typeof info.app === "string" ? info.app : null,
          version: typeof info.version === "string" ? info.version : null,
        });
        setStatus("backend ready");
      })
      .catch(() => {
        recordBackendHealth(BACKEND_UNREACHABLE);
        setStatus("offline — demo mode");
      });
  }, [setStatus]);

  // P1.3 wave 3, Lane D: load the GLOBAL-scope Plot Recipe cache once at
  // boot (store/globalPlotRecipes.ts) -- a separate, non-project store, so
  // this is its own tiny effect rather than folded into
  // useWorkspaceAutosave's project-workspace restore above. Dynamic import
  // (the `hasDesktopShell()` lock-provider effect above is the SAME shape in
  // this file), MEASURED against a plain static import (bundle-size budget,
  // MAIN_PLAN #29): the dynamic form came out smaller. (When first measured,
  // `lib/plotRecipe.ts` was still eager via `lib/workspace.ts`'s synchronous
  // `parseWorkspace`; the R8 schema split -- `lib/plotRecipeSchema.ts` --
  // has since made capture lazy, so this boundary is worth re-measuring in
  // the next bundle-diet pass.) Every variant tried in the original wave was
  // measured rather than assumed; this was the smallest found.
  useEffect(() => {
    // P3.4 residual: runLazy, so a failed chunk load toasts instead of
    // silently leaving the global recipes unloaded.
    void runLazy("Loading global plot recipes…", () => import("./store/globalPlotRecipes")).then(
      (m) => m.useGlobalPlotRecipes.getState().hydrate(),
      onLoadFailure,
    );
  }, []);

  // Restore the autosaved library on startup + debounce-save workspace changes
  // (extracted — component-ceiling ratchet).
  useWorkspaceAutosave();
  useProjectLockHeartbeat();

  // PR I2 (P0-3/P1-1): swap in the real cross-process filesystem lock
  // provider the moment a desktop shell is present — a plain synchronous
  // check, same convention `runSaveWorkspace`/every other desktop-detection
  // call site in this codebase already uses (the shell cookie is
  // there before this component's effects run). Dynamic import keeps the
  // lock wire+adapter out of the eager bundle — browser tabs never need it,
  // and in desktop mode the module resolves in milliseconds at startup, long
  // before any user gesture can reach an open/save path that consults the
  // provider.
  useEffect(() => {
    let cancelled = false;
    let disarm: (() => void) | undefined;
    if (hasDesktopShell()) {
      void runLazy("Loading desktop project lock…", () => import("./lib/desktopLockProvider")).then((m) => {
        useProjectLock.getState().setProvider(m.createDesktopLockProvider());
      }, onLoadFailure);
      // gap-4 G14: probe the native clipboard once, so a copy click reads a
      // cached answer instead of awaiting the bridge before the write.
      void import("./lib/desktopClipboard").then((m) => m.primeNativeClipboard(), () => {});
      // The desktop shells' unsaved-changes prompt on close.
      void runLazy("Loading the close guard…", () => import("./lib/closeGuard")).then((m) => {
        if (!cancelled) disarm = m.installCloseGuard();
      }, onLoadFailure);
    }
    return () => {
      cancelled = true;
      disarm?.();
    };
  }, []);

  // Non-desktop branch (a plain `qz` browser tab, M4 update — this USED TO
  // say "keeps the in-memory default... not a gap"; it no longer does):
  // swap in the localStorage-backed cross-tab provider (dynamic import, same
  // eager-bundle reasoning as the desktop branch above), then ENGAGE the
  // lock state machine for the shared browser autosave slot the moment the
  // real provider is live (M1 — see useWorkspaceAutosave.ts's header for why
  // that slot, not an explicit project path, is the actual same-browser
  // collision surface here). `engageBrowserAutosaveLock` must run strictly
  // AFTER `setProvider` — both inside this SAME `.then()`, never split
  // across two effects — or it would race the in-memory default still being
  // live and lock nothing meaningful. Closes the "browser multi-tab" defer
  // named in `plans/RELEASE_BLOCKERS.md`'s I2 entry for that ONE slot; see
  // `lib/browserLockProvider.ts`'s header for the primitive-level honest
  // scope (same browser/origin only) and `store/projectLock.ts`'s header for
  // what is STILL uncovered (an explicit named-file browser open/save).
  //
  // N2/N5 (coordinator review round 3): `installBrowserAutosaveReengage()`
  // registers the event-driven recovery triggers (a `pageshow` bfcache
  // restore, a `visibilitychange`-to-visible, and a definite-loss store
  // watcher) that keep a read-only/demoted tab from staying autosave-dead
  // forever once the slot frees — see useWorkspaceAutosave.ts's own header
  // for the full account (that module owns the actual trigger logic; this
  // effect only registers/tears it down at the same install site M1 already
  // uses). Registered BEFORE the dynamic import resolves (not gated on it)
  // so an instant back-navigation before the module even loads still can't
  // leave this tab without recourse.
  //
  // M6: cleanup — `cancelled` stops a stale `.then()` from installing after
  // this effect was torn down (a React StrictMode double-mount, or a real
  // unmount); `provider.dispose()` removes the `pagehide` listener
  // `createBrowserLockProvider` registered, and `teardownReengage()` removes
  // the N2 listeners/subscription — a remount can never leak a second
  // permanent one of either (mirrors `lib/sessionMarker.ts`'s
  // `installSessionMarker()` returning its own teardown).
  useEffect(() => {
    if (hasDesktopShell()) return;
    let cancelled = false;
    let dispose: (() => void) | null = null;
    const teardownReengage = installBrowserAutosaveReengage();
    void runLazy("Loading browser project lock…", () => import("./lib/browserLockProvider")).then((m) => {
      if (cancelled) return;
      const lock = useProjectLock.getState();
      const provider = m.createBrowserLockProvider(lock.instanceId);
      dispose = provider.dispose;
      lock.setProvider(provider);
      void engageBrowserAutosaveLock();
    }, onLoadFailure);
    return () => {
      cancelled = true;
      teardownReengage();
      dispose?.();
    };
  }, []);

  // ── trap browser back/forward (mouse back button, ⌫ in old browsers) ──
  // The app is a single-page view with no in-app navigation, so a "back"
  // gesture unloads / "reloads" it (losing transient UI state). Push a
  // sentinel history entry and re-push on every popstate so back/forward
  // can't leave the app. Harmless in the desktop shell.
  // Ported from fermiviewer 9ec93a0.
  useEffect(() => {
    history.pushState(null, "", location.href);
    const onPop = () => history.pushState(null, "", location.href);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Global keyboard shortcuts (Cmd/Ctrl + key), Delete-to-remove, single-key
  // tools — extracted to useGlobalShortcuts (MAIN_PLAN #1).
  useGlobalShortcuts();

  // Curated palette actions — store setters are stable, so build once. The
  // Analyze group (the bulk of the command copy) joins right after mount.
  const [actions, setActions] = useState<Action[]>(() => buildCoreActions(useApp.getState));
  useEffect(() => {
    fullCommands.core().then(
      (m) => setActions(m.buildAppActions(useApp.getState)),
      (e: unknown) => toast(`Could not load the Analyze commands and menu help (reload to retry): ${e instanceof Error ? e.message : "error"}`, "danger"),
    );
  }, []);

  // Windows mode takes the stage + Inspector columns, except while a full-
  // workspace view (Quick Figure Builder, Library tiles) is up.
  const layoutHost = windowsMode && !quickFigureBuilderDatasetId && libraryViewMode !== "tiles";
  const docked = !layoutHost && dock.owner;
  // Owner decision 2026-11-25: a dock too narrow floats; the Library's width
  // is part of that test, so re-check when it collapses or is resized.
  const libraryPanelWidth = useApp((s) => s.libraryPanelWidth);
  useEffect(refreshToolDock, [leftCollapsed, libraryPanelWidth]);
  // Side panels: the stored choice / automatic rules, and a strip icon's drop-over
  // (store/panelLayout.ts). `.lo` / `.ro` only mean something while that panel is a strip.
  const inspectorAvailable = !layoutHost && !docked;
  usePanelLayout(inspectorAvailable);
  const look = panelPrefsSlot.use().look;
  const overlay = usePanelOverlay((o) => o.panel);
  // The Classic look is one more stylesheet over the same components; nothing loads for the default look.
  useEffect(() => {
    if (look === "classic") void runLazy("Loading the Classic look…", () => import("./styles/classicLook")).then(() => {}, onLoadFailure);
  }, [look]);
  const mainCls = `qzk-main${layoutHost ? " wl" : rightCollapsed ? " rc" : ""}${leftCollapsed ? " lc" : ""}${docked ? " tooldock" : ""}${leftCollapsed && overlay === "left" ? " lo" : ""}${rightCollapsed && inspectorAvailable && overlay === "right" ? " ro" : ""}`;
  const mainStyle = docked ? ({ "--dock-w": dockColumnWidth(dock.width, leftCollapsed) } as CSSProperties) : undefined;

  return (
    <div className="qzk-app" data-look={look} {...appRootFocusProps}>
      {/* DOM (tab) order: menus first, then the title bar's icon buttons; CSS pins the visual rows. */}
      <MenuBar actions={actions} onOpenPalette={() => setCmdk(true)} />
      <TitleBar />
      {/* The window layout's one toolbar row; the windows' host draws into it (GUI redesign 4.1). */}
      {windowsMode && <div className="qzk-actionbar" id="qz-actionbar">{!layoutHost && <IdleActionBar />}</div>}
      {hasData && <TechniqueBanner />}
      <WorkspaceErrorBoundary resetKey={workspaceResetKey}>
        <main className={mainCls} style={mainStyle}>
          <Library viewMode={libraryViewMode} onViewModeChange={changeLibraryViewMode} />
          {leftCollapsed && <PanelStrip side="left" viewMode={libraryViewMode} onViewMode={changeLibraryViewMode} />}
          {layoutHost ? (
            <LayoutHost />
          ) : quickFigureBuilderDatasetId ? (
            <QuickFigureBuilderWorkspace />
          ) : libraryViewMode === "tiles" ? (
            <LibraryWorkspace onClose={closeLibraryWorkspace} />
          ) : (
            <Stage />
          )}
          {!layoutHost && <Inspector />}
          {rightCollapsed && inspectorAvailable && <PanelStrip side="right" viewMode={libraryViewMode} onViewMode={changeLibraryViewMode} />}
          {overlay !== null && <PanelOverlayDismiss />}
          {/* The docked window sits over this slot (overlays/useToolWindowDock.ts). */}
          {docked && <div className="qzk-tooldock-slot" aria-hidden="true" />}
        </main>
      </WorkspaceErrorBoundary>
      <StatusBar />
      <CommandPalette actions={actions} />
      <AppOverlays />
      <WindowFileDrop />
    </div>
  );
}
