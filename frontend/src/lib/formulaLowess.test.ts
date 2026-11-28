// lowess() of the worksheet formula language (lib/formulaLowess.ts), held to statsmodels'
// `nonparametric.lowess(y, x, frac, it, delta=0)`. The constants below were produced by statsmodels 0.15 alone
// (never by this code); the wire fixture formula_signal_headless.json holds more, asserted here and by pytest.
// Floats compare within a tolerance, never ==.

import { describe, expect, it } from "vitest";

import { lowess } from "./formulaLowess";

const X = [0.012, 0.1852, 0.4528, 0.4876, 0.5393, 0.608, 0.6421, 1.4904, 2.0325, 2.2732, 2.3451, 2.7145, 2.858, 3.1645, 3.2494, 3.8337, 3.924, 4.0847, 4.3495, 4.3667, 4.9302, 5.0336, 5.1533, 5.556, 6.5237, 6.7669, 6.7918, 6.9851, 7.075, 8.05, 8.0622, 8.0794, 8.4423, 8.7009, 8.722, 8.7965, 8.9545, 8.9768, 9.7419, 9.9918];
const Y = [0.3631, 0.3991, -0.1619, 0.5501, 0.183, 0.5811, 0.612, 4.4002, 0.8253, 0.6866, 1.0035, 0.0598, 0.5012, -0.3526, -0.207, -0.8903, -0.2704, -0.6389, -0.2054, -0.7483, -0.7229, -0.6966, -1.0863, -0.6858, 0.6433, 0.3461, 0.5436, 0.6393, 0.8944, 0.8714, 0.9327, 1.0474, 0.8628, 0.4028, 0.9151, 0.1982, 0.0928, 0.0484, -0.0217, -0.6453];
// statsmodels lowess(Y, X, frac=0.35, it=3, delta=0): a spike at row 7 that the robust passes shrug off
const FIT = [0.31738249413985237, 0.35292975800582377, 0.40699965933643917, 0.41390817336704033, 0.424108645640235, 0.4375478653492033, 0.4441737911021667, 0.6018038693905824, 0.6112073886717682, 0.7168042608883031, 0.6661796929783972, 0.3453283952348681, 0.23979646971074012, 0.012105199704515568, -0.04495263822838588, -0.4067383310211126, -0.4391904520542085, -0.49643699211059217, -0.5720779848891251, -0.5766319692456817, -0.6810971850417095, -0.6535458603909169, -0.5678012183334833, -0.3629023763025782, 0.2734372190845684, 0.47180537180630355, 0.49378845731391174, 0.6147327841473624, 0.6443970555981895, 0.7502472672122623, 0.7462787547214659, 0.7406047725605869, 0.6436324893378567, 0.45955432524801915, 0.4442881674769075, 0.38996854015999405, 0.2728132065150305, 0.2560967523535855, -0.3253056180291455, -0.5137745661879155];

const near = (got: readonly number[], want: readonly number[]): void => {
  expect(got).toHaveLength(want.length);
  want.forEach((w, i) => expect(Math.abs(got[i] - w), `row ${i}: ${got[i]} vs ${w}`).toBeLessThanOrEqual(1e-9 * Math.abs(w) + 1e-12));
};

describe("lowess agrees with statsmodels", () => {
  it("40 irregular rows with an outlier, three robustifying passes", () => {
    near(lowess(X, Y, 0.35, 3), FIT);
  });
  it("rows given out of x order come back in row order", () => {
    const order = [5, 2, 0, 39, 7, 20, 11, 30, 1, 3, 4, 6, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34, 35, 36, 37, 38];
    near(lowess(order.map((i) => X[i]), order.map((i) => Y[i]), 0.35, 3), order.map((i) => FIT[i]));
  });
  it("tied x values repeat the first fit and keep row order (statsmodels with a stable sort)", () => {
    const x = [1, 2, 2, 3, 4, 4, 4, 5, 6, 7];
    const y = [2.0, 3.1, 2.5, 4.0, 3.2, 5.5, 4.4, 6.0, 5.1, 7.7];
    near(lowess(x, y, 0.5, 3), [1.9583454628324226, 2.925104439811163, 2.925104439811163, 4.0, 3.2, 3.2, 3.2, 6.0, 6.85, 7.699999999999999]);
  });
  it("a straight line is its own LOWESS at any frac and number of passes", () => {
    const x = Array.from({ length: 15 }, (_, i) => i * 0.7);
    const y = x.map((v) => 2 - 3 * v);
    for (const [frac, it] of [[0.3, 0], [0.6, 3], [1, 2]]) near(lowess(x, y, frac, it), y);
  });
});
