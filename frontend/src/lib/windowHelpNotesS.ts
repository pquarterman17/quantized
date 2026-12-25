// Window help topics: signal processing. Assembled with the other topic files in
// windowHelp.ts; docs/window-notes.md carries the same text.

import type { WindowNote } from "./windowHelpTypes";

export const WINDOW_NOTES_S: readonly WindowNote[] = [
  {
    id: "signal-two-inputs",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Two-input operations",
    detail:
      "Correlation and other two-input operations use the finite rows in the shared X range of both worksheets. A worksheet with a row window reads its analysis view (excluded and filtered rows left out); the other follows the Use excluded/filtered rows choice. Both sources remain linked for recalculation.",
  },
  {
    id: "signal-iir",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "IIR filter cutoffs",
    detail:
      "Cutoffs must lie below the Nyquist frequency. For Chebyshev II and elliptic filters the cutoffs are the stop-band and pass-band edges respectively. Zero-phase filtering is non-causal and uses future samples; causal filtering delays the signal (see the phase plot).",
  },
  {
    id: "signal-bound-uncertainty",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Bound uncertainty",
    detail:
      "The uncertainty bound to a signal is propagated through a linear operation with squared weights, assuming the input points are independent. The result is the diagonal only: neighbouring output points are correlated, so a further smoothing, derivative or integral of this output cannot reuse it. Drop the uncertainty for the output to continue when it cannot be propagated.",
  },
  {
    id: "signal-extra-operations",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Unwrap, envelope, coherence, decimate, zoom FFT",
    detail:
      "Unwrap removes jumps of 2π (or 360°) between neighbouring rows, in row order; blank rows stay blank. Envelope draws a curve through the local maxima and minima and needs an increasing X; raise the minimum distance to skip noise ripples. Coherence is the magnitude-squared coherence by Welch averaging, from 0 to 1 against frequency; it needs exactly two signal columns and a uniform X, and many segments are needed for a trustworthy value near 0. Anti-aliased decimation low-passes below the new Nyquist rate and then keeps every Nth row, so fast content cannot alias; it differs from Keep every Nth row, which does not filter. Zoom FFT is an amplitude spectrum sampled finely on a band (chirp-z): it shows peaks a plain FFT samples too coarsely, but the resolution is still set by the record length.",
  },
  {
    id: "signal-inverse-fft",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Inverse FFT",
    detail:
      "Run Spectrum · FFT with Output = Magnitude + phase and Window = none, optionally edit the Magnitude column (zero a band, notch a line), then invert it. Spectra from other sources are refused: the scale and length come from the FFT's own record.",
  },
  {
    id: "signal-wavelets",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Wavelet operations",
    detail:
      "Continuous wavelet transform: pick one signal column; it needs an increasing, uniform X. The scalogram is a map dataset; blank limits mean automatic. Broad real wavelets (Mexican hat, Gaussian) smear the ridge; Morlet is the accurate one. Coefficients are L2-normalised (each scale is divided by √scale, scales in samples), as PyWavelets and OriginPro do. Discrete decomposition: one column per level, the approximation cA and the details cD, coarse to fine; shorter levels are padded blank and the sheet records how to rebuild the signal. It needs a uniform X and no blank values. Reconstruct: rebuilds the signal from the ticked components only (the rest are set to zero); all ticked gives the input back. Smooth: tick the detail levels to remove (D1 is the finest); the approximation and the other levels are kept. Or fill the cutoff (OriginPro's wtsmooth): that share of the detail coefficients is zeroed, finest level first and from the last index back, and the ticks are ignored; pair it with the origin-periodic edge extension to match Origin. Denoise: the noise σ = median |finest detail| / 0.6745, and the estimated σ and thresholds are listed under the preview. The percent rule is OriginPro's custom threshold: one hard threshold for every level, no noise estimate. The sqtwolog rule is OriginPro's too: one hard threshold, sqrt(2 log10 M) for M detail coefficients, that does not depend on the data; it needs the origin-periodic edge extension, as Origin's own transform uses.",
  },
  {
    id: "signal-spectral",
    window: "signal-processing",
    windowTitle: "Signal processing",
    topic: "Spectral analysis and spectrogram",
    detail:
      "Resampling is never automatic. X that is only jittered or rounded (every row within a fifth of a step of an even grid) is read as even. For correlation, different worksheet grids need the explicit opt-in and the coarser spacing is used over their overlap. Closed or repeated sweeps must be split before spectral analysis. Frequency is in cycles per X unit, and the X axis must be evenly spaced unless resampling is on. The spectrogram reads the included rows in their original order, never overwrites the source, and Add creates a map worksheet you can open in the Map tab.",
  },
];
