// Model pane: the bar under the layer table that works on repeat groups. With a selected row inside a group it holds that
// group's controls (count, the separate roughness of its top interface, move, ungroup, write out); with a run of
// selected rows that are not in a group it offers "Repeat…" to make one. Inline, in the pane; a refusal is one sentence.

import { useEffect, useRef, useState } from "react";

import { MAX_REPEAT_COUNT, spanOf } from "../../../lib/reflWsRepeat";
import { MAX_WRITE_OUT_ROWS } from "../../../lib/reflWsRepeatOps";
import { Button } from "../../primitives";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import HelpButton from "../../primitives/HelpButton";
import RepeatDrift from "./RepeatDrift";
import type { RepeatEdits } from "./repeatEdits";
import type { WsLayer, WsRepeat } from "./reflWsTypes";
import Icon from "../../../lib/Icon";
import { ARROW_DOWN, ARROW_UP } from "../../../lib/glyphPaths";

export default function RepeatBar({
  idPrefix,
  layers,
  repeats,
  group,
  range,
  edits,
  focusTick,
}: {
  /** Distinguishes the two stacks' fields. */
  idPrefix: string;
  layers: readonly WsLayer[];
  repeats: readonly WsRepeat[] | undefined;
  /** The group the selected row belongs to. */
  group: WsRepeat | undefined;
  /** The selected rows, top to bottom (one or more). */
  range: readonly string[];
  edits: RepeatEdits;
  /** Changes when the count in the gutter was clicked: the count field takes focus. */
  focusTick: number;
}) {
  const [asking, setAsking] = useState(false);
  const [count, setCount] = useState(2);
  const [notice, setNotice] = useState<string | null>(null);
  const countField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusTick > 0) countField.current?.querySelector("input")?.focus();
  }, [focusTick]);
  // A different selection is a different question.
  const key = group?.id ?? range.join("|");
  useEffect(() => {
    setNotice(null);
    setAsking(false);
  }, [key]);

  const films = range.filter((id) => {
    const at = layers.findIndex((l) => l.id === id);
    return at > 0 && at < layers.length - 1;
  });
  const free = !group && films.length > 0 && films.length === range.length && !films.some((id) => repeats?.some((g) => g.layerIds.includes(id)));
  if (!group && !free) return null;

  if (group) {
    const span = spanOf(layers, group);
    const rows = span ? layers.length + (group.count - 1) * (span.last - span.first + 1) : 0;
    const size = span ? span.last - span.first + 1 : 0;
    return (
      <div className="qzk-ws-rbar" role="group" aria-label="Repeat group">
        <label className="qzk-ws-rbar-count">
          Repeated
          <span ref={countField}>
            <BufferedNumberField
              className="qzk-ws-num"
              id={`${idPrefix}-repeat-count`}
              aria-label="Repeat count"
              value={group.count}
              min={1}
              max={MAX_REPEAT_COUNT}
              required
              width={52}
              onValue={(v) => v !== undefined && setNotice(edits.count(group.id, Math.round(v)))}
            />
          </span>
          times
        </label>
        <label className="qzk-ws-rbar-top" title="Give the very top interface of the group its own roughness, apart from the first layer's">
          <input type="checkbox" checked={group.topRoughness !== undefined} onChange={(e) => edits.top(group.id, e.target.checked)} />
          Own top roughness
        </label>
        {group.topRoughness && (
          <BufferedNumberField
            className="qzk-ws-num"
            aria-label="Roughness of the top interface"
            value={group.topRoughness.value}
            min={0}
            required
            width={52}
            onValue={(v) => v !== undefined && edits.topValue(group.id, v)}
          />
        )}
        <label className="qzk-ws-rbar-top" title="Let the periods change steadily from the first (top) to the last (nearest the substrate)">
          <input type="checkbox" checked={group.drift?.on === true} onChange={(e) => edits.drift(group.id, e.target.checked)} />
          Drift
        </label>
        <RepeatDrift group={group} edits={edits} />
        <span className="qzk-ws-rbar-btns">
          <Button size="sm" title="Move the whole group up one row" disabled={!span || span.first <= 1} onClick={() => span && edits.moveGroup(group.id, span.first - 1)}>
            <span>Group <Icon d={ARROW_UP} label="up" /></span>
          </Button>
          <Button size="sm" title="Move the whole group down one row" disabled={!span || span.last >= layers.length - 2} onClick={() => span && edits.moveGroup(group.id, span.first + 1)}>
            <span>Group <Icon d={ARROW_DOWN} label="down" /></span>
          </Button>
          <Button size="sm" title="Keep the layers as plain rows and drop the repeat" onClick={() => edits.ungroup(group.id)}>
            Ungroup
          </Button>
          <Button
            size="sm"
            disabled={rows > MAX_WRITE_OUT_ROWS}
            title={rows > MAX_WRITE_OUT_ROWS ? `Writing out ${group.count} repeats would make ${rows} layers; the limit is ${MAX_WRITE_OUT_ROWS}` : `Write every repeat out as its own ${size} rows, so each can differ`}
            onClick={() => setNotice(edits.writeOut(group.id))}
          >
            Write out all repeats
          </Button>
        </span>
        <HelpButton topic="refl-repeat" label="repeated layers" />
        {notice && <div className="qzk-wsd-note qzk-wsd-bad qzk-ws-rbar-note" role="alert">{notice}</div>}
      </div>
    );
  }

  return (
    <div className="qzk-ws-rbar" role="group" aria-label="Repeat the selected layers">
      {asking ? (
        <>
          <label className="qzk-ws-rbar-count">
            Repeat {films.length === 1 ? "this layer" : `these ${films.length} layers`}
            <BufferedNumberField className="qzk-ws-num" aria-label="Number of repeats" value={count} min={1} max={MAX_REPEAT_COUNT} required width={52} onValue={(v) => v !== undefined && setCount(Math.round(v))} />
            times
          </label>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              const err = edits.group(films, count);
              setNotice(err);
              if (!err) setAsking(false);
            }}
          >
            Repeat
          </Button>
          <Button size="sm" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button size="sm" title="Make the selected layers a repeated group (shift-click or Shift plus an arrow key in a name selects more)" onClick={() => setAsking(true)}>
          Repeat…
        </Button>
      )}
      {notice && <div className="qzk-wsd-note qzk-wsd-bad qzk-ws-rbar-note" role="alert">{notice}</div>}
    </div>
  );
}
