// The quiet line in the middle of an empty desk while plots are in desktop windows of their own: otherwise the desk reads as
// empty and broken. One line, one button; it is not drawn when nothing is out.
import { popOutOf } from "../../../store/popouts";
import { useOutIds } from "./useOutIds";

export default function PlotsOutNote({ fallback }: { fallback: string | null }) {
  const ids = useOutIds().filter((id) => id.startsWith("plot:"));
  const n = ids.length;
  if (n === 0) return <div className="qzk-wl-empty">{fallback}</div>;
  return (
    <div className="qzk-wl-empty qzk-wl-plots-out" role="status">
      <span>{n === 1 ? "1 plot is in its own window" : `${n} plots are in windows of their own`}</span>
      <button
        type="button"
        className="qzk-wl-plots-back"
        onClick={() => ids.forEach((id) => popOutOf(id)?.close())}
      >
        Bring back
      </button>
    </div>
  );
}
