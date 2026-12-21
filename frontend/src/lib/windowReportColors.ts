// Series colours of the figures the analysis windows send to a report. A frozen report figure has no
// plot palette to cycle through, so every series would come out one colour; these are the Okabe-Ito
// colours (colour-blind safe, readable on the white page of a Word or PDF report).
export const REPORT_COLOR = { data: "#0072B2", fit: "#D55E00", other: "#009E73", grey: "#666666" } as const;
