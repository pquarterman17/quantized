// File > Close project and File > New > Project (lazy). Both leave an empty,
// unnamed project behind, as one undo step: Undo brings the project back under
// its own name (store/projectFollowsHistory). Nothing goes to the Trash --
// closing a project deletes nothing.

// loadWorkspace is read on the next line, so the bodies must be in first.
import "../store/moreActionsReady";
import { followProjectHistory } from "../store/projectFollowsHistory";
import { closeProjectLock } from "../store/projectLockLifecycle";
import { closeRelinkPanel } from "../store/relinkPanel";
import { useApp } from "../store/useApp";
import { resetBrowserFile } from "./browserFileHandle";
import { rejectIfImportRunning } from "./importRunningGuard";
import { hasWorkspaceContent } from "./openWorkspaceReplace";
import { mayReplace } from "./saveGuard";

export async function closeProject(label: "close project" | "new project"): Promise<boolean> {
  if (rejectIfImportRunning()) return false;
  if (!(await mayReplace()) || rejectIfImportRunning()) return false;
  followProjectHistory(); // before the entry is pushed: it records the project being closed
  if (hasWorkspaceContent(useApp.getState)) useApp.getState().recordHistory(label);
  closeRelinkPanel();
  useApp.getState().loadWorkspace({
    datasets: [],
    folders: [],
    activeId: null,
    selectedIds: [],
    expandedFolders: [],
    originFigures: [],
    originFidelity: [],
    reports: [],
    figureDocs: [],
    editableFigures: [],
  });
  closeProjectLock();
  resetBrowserFile();
  useApp.getState().setCurrentProject(null);
  useApp.getState().setStatus(label === "new project" ? "new project" : "project closed");
  return true;
}
