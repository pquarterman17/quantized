// An analysis tool window's title-bar pin (WORKSPACE_LAYOUT_PLAN P4, D8): the
// tool follows the focused plot; the pin keeps a pinnable tool's input on one
// dataset (store/layoutToolActions), a run pins it automatically, and a tool
// that reads the plot directly says why it cannot be pinned.

import { pinOf } from "../../../lib/windowLayout/pins";
import { toolRef } from "../../../lib/windowLayout/refs";
import { pinRefusal } from "../../../lib/windowLayout/toolCatalog";
import { useLayoutTools } from "../../../store/layoutTools";
import { pinTool, unpinTool } from "../../../store/layoutToolActions";
import { useApp } from "../../../store/useApp";
import { announce } from "./layoutAnnounce";
import { useSeenName } from "./useSeenName";
import { workshopHelpTopic } from "../../../lib/workshopHelp";
import { ToolWindowHelpButton } from "../../overlays/ToolWindowTitleButtons";
import Icon from "../../primitives/Icon";
import { PIN } from "../../../lib/glyphPathsPanels";

/** The tool's pin, with what it follows. Pressed = pinned. */
export default function ToolTitle({ id, help = true }: { id: string; help?: boolean }) {
  const tool = useLayoutTools().get(id);
  const ref = toolRef(id);
  const pinned = useApp((s) => pinOf(s.windowLayout, ref));
  const shown = pinned ?? tool?.autoPin ?? null;
  const live = useApp((s) => (shown ? s.datasets.find((d) => d.id === shown)?.name : undefined));
  const name = useSeenName(shown, live) ?? "a removed dataset";
  if (!tool) return null;
  const refusal = pinRefusal(id, tool.title);
  const mode = pinned ? `pinned to ${name}` : tool.autoPin ? `pinned to ${name} while it runs` : "following the graph";
  // Pressed means pinned (by you or for a run); pressing a pressed pin releases it (a run keeps
  // its input until it ends, and says so).
  const press = () => announce(shown !== null ? unpinTool(id) : pinTool(id));
  return (
    <>
      {help && <ToolWindowHelpButton panelName={tool.title} topic={tool.helpTopic ?? workshopHelpTopic(id) ?? tool.title} />}
      {shown && (
        <span className="qzk-wl-data-src" data-testid={`tool-pin-${id}`} title={`${tool.title} ${mode}`}>
          <span className="qzk-wl-data-mode">· {mode}</span>
        </span>
      )}
      {/* A result shows what it recorded: there is no plot for it to follow or be pinned to. */}
      {id !== "analysis-result" && id !== "report" && <button
        type="button"
        className="qzk-wl-close qzk-wl-pin"
        aria-label={`Pin ${tool.title} (${mode})`}
        aria-pressed={shown !== null}
        aria-disabled={refusal ? true : undefined}
        title={refusal ?? (shown !== null ? "Pinned to this dataset; press to follow the focused graph again." : "Following the focused graph; press to keep this tool on its current dataset.")}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={press}
      >
        <Icon d={PIN} />
      </button>}
    </>
  );
}
