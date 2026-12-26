// Which layout windows are work surfaces (a graph, the data window): menus return keyboard focus to one
// (lib/focusReturn), and the Delete key acts on what is selected in it (lib/deleteSelection). The Format panel,
// the Analysis panel and a docked tool are not: focus is never sent to them.

export function isWorkSurfaceWindow(refId: string): boolean {
  return refId !== "style" && refId !== "analysis" && !refId.startsWith("tool:");
}
