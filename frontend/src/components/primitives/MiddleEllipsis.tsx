import { splitNameTail } from "../../lib/nameSplit";

/** A one-line name that, when the row is too narrow, is cut in the MIDDLE so its
 *  last characters (the part that distinguishes look-alike file names) stay
 *  readable. Renders the name unchanged when it is short. The parent supplies
 *  the width (`min-width: 0; overflow: hidden`); the full name is the parent's
 *  tooltip/aria-label. */
export function MiddleEllipsis({ text }: { text: string }) {
  const { head, tail } = splitNameTail(text);
  if (!tail) return <>{text}</>;
  return (
    <span className="qz-mid-ellipsis">
      <span className="qz-mid-ellipsis-head">{head}</span>
      <span className="qz-mid-ellipsis-tail">{tail}</span>
    </span>
  );
}
