// Format a note (plan item 56, P62 to P65): the popup of an annotation, opened by a double-click on it or "Format…" in its
// right-click menu. Same shell as the Axis, Plot details and Legend popups: tabs over one draft, Apply writes and keeps the popup
// open, OK applies and closes, Cancel closes and keeps what was applied, the whole session is ONE undo step. Mounted in the
// lazy `FigureDialogs` host, which owns the modal frame and focus. The note's text, size, family, bold, italic, colour,
// rotation, frame and pin are all here; `noteDraft.ts` turns the draft into the store patch.
import { useRef, useState } from "react";

import { useApplySession } from "../../../lib/useApplySession";
import { formatAnnotation } from "../../../store/objectFormat";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import ApplyButtons from "./ApplyButtons";
import { draftFromNote, notePatch, type NoteDraft } from "./note/noteDraft";
import NoteFrameTab from "./note/NoteFrameTab";
import NoteTextTab, { type SetDraft } from "./note/NoteTextTab";
import PopupTabs from "./PopupTabs";

const TABS = ["Text", "Frame", "Position"] as const;
type Tab = (typeof TABS)[number];

export interface NoteConv {
  toPage: { x: number; y: number };
  toData: { x: number; y: number };
}

export default function NoteDialog({ id, conv, onClose }: { id: string; conv?: NoteConv; onClose: () => void }) {
  const note = useApp((s) => s.annotations.find((a) => a.id === id));
  const [draft, setDraftState] = useState<NoteDraft | null>(() => (note ? draftFromNote(note) : null));
  const touched = useRef(new Set<keyof NoteDraft>());
  const [tab, setTab] = useState<Tab>("Text");
  const inSession = useApplySession("format note");
  if (!note || !draft) return <div className="qzk-ds-meta">This note no longer exists.</div>;

  const set: SetDraft = (key, value) => {
    touched.current.add(key);
    setDraftState((d) => (d ? { ...d, [key]: value } : d));
  };
  const blank = draft.text.trim() === "" && touched.current.has("text");
  const apply = () => {
    inSession(() => formatAnnotation(id, (current) => notePatch(current, draft, touched.current, conv)));
    touched.current.clear(); // what is written is the note now: the next Apply writes only what changes after it
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 380 }}>
      <PopupTabs tabs={TABS} tab={tab} onTab={setTab} label="Note settings" idPrefix="note" />
      <div role="tabpanel" id="note-panel" aria-labelledby={`note-tab-${tab}`} style={{ minHeight: 200 }}>
        {tab === "Text" && <NoteTextTab draft={draft} set={set} />}
        {tab === "Frame" && <NoteFrameTab draft={draft} set={set} />}
        {tab === "Position" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="note-pin">Pinned to</label>
              <Select
                id="note-pin"
                aria-label="Note pinned to"
                disabled={!conv}
                options={[{ value: "data", label: "Data (follows zoom)" }, { value: "page", label: "Page (stays on zoom)" }]}
                value={draft.pin}
                onChange={(e) => set("pin", e.target.value as "data" | "page")}
              />
            </div>
            {!conv && <div className="qzk-helptext">Open the note from the graph (double-click it) to change what it is pinned to.</div>}
          </div>
        )}
      </div>
      {blank && <div role="alert" className="qzk-msg">A note needs text.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} disabledReason={blank && "A note needs text."} />
      </div>
    </div>
  );
}
