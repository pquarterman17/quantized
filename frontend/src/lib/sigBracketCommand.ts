// Insert > Significance bracket: arms the two-click tool on the statistics plot on screen (`store/sigBracketTool`), or says why it cannot.
// Lazy: `commands/plotCommands` loads this on the first use, so the command costs the start-up bundle its entry and nothing else.
import { armSigBracket } from "../store/sigBracketTool";
import { useApp } from "../store/useApp";

/** Why the stage on screen takes no significance bracket, or null. */
export function sigBracketBlock(s: { statMode: boolean; statPicks: { mode?: string; cols?: { facet?: unknown } | null }; polarMode: boolean }): string | null {
  if (!s.statMode || s.polarMode) return "it stands between the groups of a box, violin, strip or bar plot (Plot type, Statistics)";
  const mode = s.statPicks.mode ?? "box";
  if (!["box", "violin", "strip", "bar"].includes(mode)) return `the ${mode} plot has no groups to put a bracket between`;
  return s.statPicks.cols?.facet ? "a faceted plot draws each panel as a graph of its own" : null;
}

export function insertSigBracket(): void {
  const st = useApp.getState();
  const why = sigBracketBlock(st);
  if (why) return st.setStatus(`Can't insert a significance bracket here: ${why}.`);
  armSigBracket();
  st.setStatus("Significance bracket: click the first group, then the second (Esc cancels)");
}
