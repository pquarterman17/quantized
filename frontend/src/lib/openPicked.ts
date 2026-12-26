// Open… takes data files as well as a project: route what the browser picker
// returned. A project among them wins (opening replaces the library). Lazy.

import type { StoreGet } from "./exportActive";
import { isDataFile } from "./openWorkspaceCommand";

export function openPicked(s: StoreGet, files: File[], openProject: (file: File, then?: () => void) => void): void {
  const project = files.find((f) => !isDataFile(f.name));
  if (!project) {
    if (files.length) void s().importFiles(files);
    return;
  }
  if (files.length === 1) return openProject(project);
  // Said once the project has replaced this one (a declined question opens nothing), so it is the line left.
  const before = s().docEpoch;
  openProject(project, () => {
    if (s().docEpoch !== before) s().setStatus(`Opening ${project.name} only: import the other files afterwards`, "warn");
  });
}
