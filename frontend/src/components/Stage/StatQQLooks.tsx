// The Q-Q plot's colour and dash controls: the scatter's colour, and the colour and dash of the reference line and of the
// confidence band (the same colour input with a "back to the theme colour" button the Pareto uses, and the dash dropdown of the
// series inspector). Absent = the plot as it always was; the screen and the export read the same saved values (`lib/statQQLooks`).

import { resolveToHex } from "../../lib/color";
import { DASH_NAMES } from "../../lib/dashListUi";
import { Checkbox } from "../primitives/Checkbox";
import { QQ_DASHES, QQ_DEFAULT_DASH, type QQDash } from "../../lib/statQQLooks";
import { QQ_LEGEND_NAMES, type QQOpts } from "../../lib/statQQOpts";
import { seriesColor } from "../../lib/uplotOpts";
import { cssVar } from "./statRender";
import IconSelect from "../primitives/IconSelect";
import { dashOptions } from "../primitives/iconPictures";

const DASH_OPTIONS = dashOptions(QQ_DASHES, DASH_NAMES);
const FALLBACK = "#808080";
type ColorKey = "pointColor" | "lineColor" | "bandColor";
type DashKey = "lineDash" | "bandDash";
const box = { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11 } as const;

interface Props {
  qq: QQOpts;
  /** One write of the merged options (cleaned by the caller). */
  set: (next: QQOpts) => void;
  /** Whether a band is drawn (its colour and dash are offered only then). */
  band: boolean;
}

export default function StatQQLooksControls({ qq, set, band }: Props) {
  const color = (key: ColorKey, name: string, theme: string) => {
    const custom = qq[key];
    return (
      <span style={box}>
        <input
          type="color" aria-label={`Q-Q ${name} colour`} title={`${name} colour${custom ? "" : " (theme colour)"}`}
          value={custom ?? resolveToHex(theme) ?? FALLBACK}
          onChange={(e) => set({ ...qq, [key]: e.target.value } as QQOpts)}
        />
        {custom && (
          <button type="button" aria-label={`Q-Q ${name} colour: back to the theme colour`} title="Back to the theme colour" style={{ fontSize: 10 }}
            onClick={() => set({ ...qq, [key]: undefined } as QQOpts)}>
            <span className="qzk-auto-chip">Auto</span>
          </button>
        )}
      </span>
    );
  };
  const dash = (key: DashKey, name: string) => (
    <IconSelect
      aria-label={`Q-Q ${name} dash`} options={DASH_OPTIONS} value={qq[key] ?? QQ_DEFAULT_DASH[key]}
      onChange={(v) => set({ ...qq, [key]: v as QQDash } as QQOpts)}
    />
  );
  const muted = cssVar("--text-dim", "#9aa");
  return (
    <span role="group" aria-label="Q-Q colours and dashes" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11 }}>
      points {color("pointColor", "point", seriesColor(0))}
      line {color("lineColor", "line", muted)} {dash("lineDash", "line")}
      <Checkbox
        checked={qq.legend !== undefined} title="A legend naming the points, the reference line and the band edges, as Origin's own Q-Q page shows"
        onChange={(v) => set({ ...qq, legend: v ? QQ_LEGEND_NAMES : undefined })}
      >
        legend
      </Checkbox>
      {band && <>band {color("bandColor", "band", muted)} {dash("bandDash", "band")}</>}
    </span>
  );
}
