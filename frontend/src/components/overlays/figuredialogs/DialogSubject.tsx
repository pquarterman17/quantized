// The object a popup edits, named in the popup's title row ("Plot details — Curve: a"), labelled by its kind. The title row owns a slot
// (`SubjectSlot`); a long name is cut with an ellipsis and carries the full text as its tooltip. Without a host (a dialog mounted alone)
// it is drawn as a plain line where it stands.
import { createContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const SubjectSlot = createContext<HTMLElement | null | undefined>(undefined);

export default function DialogSubject({ kind, name }: { kind?: string; name: ReactNode }) {
  return (
    <SubjectSlot.Consumer>
      {(slot) => {
        const text = `${kind ? `${kind}: ` : ""}${typeof name === "string" ? name : ""}`;
        const body = <span className="qz-dialog-subject-in" title={text}>{kind ? `${kind}: ` : ""}{name}</span>;
        if (slot === undefined) return <div className="qzk-ds-meta">{body}</div>;
        return slot ? createPortal(<>{"— "}{body}</>, slot) : null;
      }}
    </SubjectSlot.Consumer>
  );
}
