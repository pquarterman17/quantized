// Kernels of the percentile and FFT filter functions of the worksheet formula language
// (percfilt, fftlow, fftband), the app twin of calc/column_formula_signal.py. The parser is in
// lib/formulaSignal.ts; this file is only numbers, in the LAZY formula chunk.
//
//   percfilt(A, window, p[, mode[, fill]])
//        scipy.ndimage.percentile_filter(a, p, size=window, mode=mode, cval=fill): the value of rank
//        floor(window * p / 100) (0-based, capped at window - 1) among the `window` rows centred on each row.
//        No interpolation: p = 50 is the median of an odd window, p = 0 the minimum, p = 100 the maximum.
//        Boundary words are scipy's: reflect (the default; the edge value repeats: d c b a | a b c d),
//        nearest, mirror (d c b | a b c d), constant (pads 0, or the plain number after it), wrap.
//   fftlow(A, cutoff)   ideal (brick-wall) low-pass: the Fourier components of the column whose frequency is
//                       at most `cutoff` are kept, the rest are zeroed. Frequency is in CYCLES PER ROW:
//                       component k of n rows is k / n, so Nyquist is 0.5 and cutoff is in (0, 0.5].
//                       The mean (k = 0) is kept.
//   fftband(A, low, high)  the same keeping components with low <= k / n <= high; 0 <= low < high <= 0.5.
//                       The mean is kept only when low is 0. Equal to numpy: irfft(rfft(a) * mask, n).
//
// Both read a column with no blanks (rows are taken as equally spaced) and are the same in the exported script.

/** In-place radix-2 complex FFT; `n` is a power of two. */
function fftPow2(re: number[], im: number[]): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let s = 0; s < n; s += len) {
      for (let k = 0; k < half; k++) {
        const a = (-2 * Math.PI * k) / len;
        const wr = Math.cos(a);
        const wi = Math.sin(a);
        const p = s + k;
        const q = p + half;
        const tr = re[q] * wr - im[q] * wi;
        const ti = re[q] * wi + im[q] * wr;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
    }
  }
}

/** In-place forward DFT of any length (radix-2, else Bluestein's chirp-z through a power-of-two convolution). */
export function fft(re: number[], im: number[]): void {
  const n = re.length;
  if ((n & (n - 1)) === 0) return fftPow2(re, im);
  const m = 2 ** Math.ceil(Math.log2(2 * n - 1));
  const wr: number[] = [];
  const wi: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = (Math.PI * ((k * k) % (2 * n))) / n; // exp(-i pi k^2 / n), the angle reduced to keep it exact
    wr.push(Math.cos(a));
    wi.push(-Math.sin(a));
  }
  const ar = new Array<number>(m).fill(0);
  const ai = new Array<number>(m).fill(0);
  const br = new Array<number>(m).fill(0);
  const bi = new Array<number>(m).fill(0);
  for (let k = 0; k < n; k++) {
    ar[k] = re[k] * wr[k] - im[k] * wi[k];
    ai[k] = re[k] * wi[k] + im[k] * wr[k];
  }
  br[0] = wr[0];
  bi[0] = -wi[0];
  for (let k = 1; k < n; k++) {
    br[k] = br[m - k] = wr[k];
    bi[k] = bi[m - k] = -wi[k];
  }
  fftPow2(ar, ai);
  fftPow2(br, bi);
  for (let k = 0; k < m; k++) {
    const r = ar[k] * br[k] - ai[k] * bi[k];
    ai[k] = -(ar[k] * bi[k] + ai[k] * br[k]); // conjugate for the inverse transform
    ar[k] = r;
  }
  fftPow2(ar, ai);
  for (let k = 0; k < n; k++) {
    const cr = ar[k] / m;
    const ci = -ai[k] / m;
    re[k] = cr * wr[k] - ci * wi[k];
    im[k] = cr * wi[k] + ci * wr[k];
  }
}

/** Keep the Fourier components with low <= k / n <= high (k folded to 0..n/2), as numpy `irfft(rfft(y) * mask, n)`. */
export function fftBand(y: readonly number[], low: number, high: number): number[] {
  const n = y.length;
  const re = Array.from(y);
  const im = new Array<number>(n).fill(0);
  fft(re, im);
  for (let k = 0; k < n; k++) {
    const f = Math.min(k, n - k) / n;
    if (f < low || f > high) re[k] = im[k] = 0;
  }
  for (let k = 0; k < n; k++) im[k] = -im[k]; // inverse = conj(fft(conj(X))) / n
  fft(re, im);
  return re.map((v) => v / n);
}

/** The row an out-of-range index stands for under scipy.ndimage's boundary `mode`, or -1 for the fill value. */
function ndIndex(mode: string, i: number, n: number): number {
  if (i >= 0 && i < n) return i;
  if (mode === "reflect") return i < 0 ? -i - 1 : 2 * n - 1 - i;
  if (mode === "mirror") return i < 0 ? -i : 2 * (n - 1) - i;
  if (mode === "wrap") return ((i % n) + n) % n;
  if (mode === "constant") return -1;
  return i < 0 ? 0 : n - 1; // nearest
}

/** scipy.ndimage.percentile_filter(y, p, size=window, mode=mode, cval=fill) for a column of at least `window` rows. */
export function percentileFilter(y: readonly number[], window: number, p: number, mode = "reflect", fill = 0): number[] {
  const n = y.length;
  const half = (window - 1) / 2;
  let rank = Math.floor((window * p) / 100);
  if (rank >= window) rank = window - 1;
  return y.map((_, r) => {
    const w: number[] = [];
    for (let j = -half; j <= half; j++) {
      const k = ndIndex(mode, r + j, n);
      w.push(k < 0 ? fill : y[k]);
    }
    return w.sort((a, b) => a - b)[rank];
  });
}
