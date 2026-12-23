// The title-bar glyph of "Move to its own window" / "Bring back": drawn, not a font arrow, so it renders alike everywhere.
export default function PopOutIcon({ out }: { out: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={out ? "M5.5 6.5 1.5 10.5M1.5 7v3.5H5M10.5 5V2.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1V4" : "M7 1.5h3.5V5M10.5 1.5 5.5 6.5M9 7.5v2a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h2"} />
    </svg>
  );
}
