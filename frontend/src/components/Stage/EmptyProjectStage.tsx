// The start page: the centre of an empty project (GUI redesign 6.3). It offers
// Open…, Import data…, Sample data… and recent projects, nothing else. Paste
// (Ctrl+V), Import with options and the rest stay in the menus and the palette.

import { useRef } from "react";

import { buildFileCommands } from "../../commands/fileCommands";
import { openRecentProject } from "../../commands/recentProjectsCommands";
import { relativeTime } from "../../lib/recentLabels";
import { formatShortcut, isMacPlatform } from "../../lib/shortcutFormat";
import { runAction } from "../../store/commands";
import { useLearningDialogs } from "../../store/learningDialogs";
import { useRecentProjects } from "../../store/recentProjects";
import { useApp } from "../../store/useApp";
import { useVisiblePendingOps } from "../../store/useVisiblePendingOps";
import { Button } from "../primitives/ButtonSelect";
import RestoreSessionCard from "./RestoreSessionCard";

/** The actions ARE the File-menu commands (same run bodies and guards, built
 *  from `buildFileCommands`). The whole window is the file drop target
 *  (components/Shell/WindowFileDrop). */
export default function EmptyProjectStage() {
  const mac = isMacPlatform();
  const recentProjects = useRecentProjects((s) => s.recentProjects);
  // A double-click on a project row must not start a second reopen: the second
  // would find the first's workspace applied and ask to replace it.
  const reopening = useRef(false);
  // an import that is running: the stage says so instead of inviting a drop while the file is on its way in
  const importing = useVisiblePendingOps().find((o) => o.label.startsWith("Importing"));
  const runCommand = (id: string): void => {
    const cmd = buildFileCommands(useApp.getState).find((a) => a.id === id);
    if (cmd) runAction(cmd);
  };
  const reopenProject = async (name: string, path: string): Promise<void> => {
    if (reopening.current) return;
    reopening.current = true;
    try {
      await openRecentProject(name, path); // the one missing/offline-aware path
    } finally {
      reopening.current = false;
    }
  };

  return (
    <section className="qzk-stage-cell qzk-empty-project" aria-label="Empty project">
      <div>
        <RestoreSessionCard />
        {importing ? (
          <>
            <h2>Importing…</h2>
            <p role="status" aria-live="polite">{importing.label.replace(/^Importing /, "")}</p>
          </>
        ) : (
          <>
            <h2>No data loaded</h2>
            <p>Drop a data file anywhere in the window, or:</p>
          </>
        )}
        <div className="qzk-empty-actions">
          <Button type="button" aria-keyshortcuts={mac ? "Meta+O" : "Control+O"} onClick={() => runCommand("open-workspace")}>
            <span>Open…</span>
            <kbd aria-hidden="true">{formatShortcut("⌘O", mac)}</kbd>
          </Button>
          <Button type="button" variant="primary" aria-keyshortcuts={mac ? "Meta+I" : "Control+I"} onClick={() => runCommand("import")}>
            <span>Import data…</span>
            <kbd aria-hidden="true">{formatShortcut("⌘I", mac)}</kbd>
          </Button>
          <Button type="button" onClick={() => useLearningDialogs.getState().show("gallery")}>
            Sample data…
          </Button>
        </div>
        {recentProjects.length > 0 && (
          <section className="qzk-empty-recent" aria-label="Recent projects">
            <h3>Recent projects</h3>
            {recentProjects.slice(0, 5).map((project) => (
              <button
                key={project.path}
                type="button"
                className="qzk-menu-item"
                title={project.path}
                onClick={() => void reopenProject(project.name, project.path)}
              >
                <span className="qzk-menu-trunc">{project.name}</span>
                <span className="qz-shortcut">{relativeTime(project.at, Date.now())}</span>
              </button>
            ))}
          </section>
        )}
      </div>
    </section>
  );
}
