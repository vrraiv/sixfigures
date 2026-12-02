"""The Fourplex experiment: lot-weighted dose-response difference in differences, exact
decomposition of Chapter 10 totals, permutation range, within-arm demeaning, and the
catch-up half-life curve (fourplex.py, fourplex_insights.py).

    python -m unittest discover -s pipeline/tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import fourplex  # noqa: E402
import fourplex_insights as model  # noqa: E402


class FourplexModel(unittest.TestCase):
    lots = np.array([2000.0, 4000, 1000, 3000, 5000, 1500])
    dose = np.array([0.0, 0.25, 0.5, 0.75, 1.0, 1.0])

    def test_arm_of_wards_matches_sixplex(self):
        self.assertEqual(fourplex.arm_of("04"), "six")
        self.assertEqual(fourplex.arm_of("23"), "early")
        self.assertEqual(fourplex.arm_of("02"), "four")

    def test_zero_pre_counts_work_and_decompose_total_homes_identically(self):
        # Detached-only neighbourhoods often had 0 multiplexes before May 2023
        pre = np.array([16.0, 24, 4, 0, 0, 0])
        post = np.array([48.0, 88, 28, 72, 160, 48])
        e = model.wls_dose(pre, post, q0=8, q1=8, lots=self.lots, dose=self.dose)
        self.assertAlmostEqual(e["t0"], pre.sum())
        self.assertAlmostEqual(e["t1"], post.sum())
        self.assertAlmostEqual(e["expected"] + e["extra"], e["t1"], places=9)

    def test_linear_dose_effect_is_recovered_exact(self):
        q0, q1 = 8, 8
        # Before: 2 homes per 10k lots per quarter everywhere; After: +3 everywhere plus +5 * dose
        pre = self.lots * q0 * (2.0 / 10_000.0)
        post = self.lots * q1 * ((2.0 + 3.0 + 5.0 * self.dose) / 10_000.0)
        e = model.wls_dose(pre, post, q0, q1, self.lots, self.dose)
        self.assertAlmostEqual(e["base_10k"], 3.0, places=9)
        self.assertAlmostEqual(e["slope_10k"], 5.0, places=9)
        unlocked = (self.lots * self.dose).sum()
        self.assertAlmostEqual(e["extra"], 5.0 / 10_000.0 * unlocked * q1, places=9)

    def test_permutation_test_and_interval_hold_the_true_slope(self):
        rng = np.random.default_rng(42)
        lots = rng.integers(500, 4000, size=30).astype(float)
        dose = np.linspace(0.0, 1.0, 30)
        # Strong linear signal (+6 per 10k lots/q) plus small noise
        dy = (2.0 + 6.0 * dose + rng.normal(0, 0.4, size=30)) / 10_000.0
        perm = model.PermutedDose(dy, dose, lots, unlocked_lots=(lots * dose).sum(), q1=8, n_perms=2000, seed=7)
        self.assertLess(perm.p(0.0), 0.01)
        self.assertAlmostEqual(perm.p(perm.beta_hat), 1.0, places=9)
        lo, hi = perm.interval(level=0.90)
        self.assertLess(lo, perm.beta_hat)
        self.assertGreater(hi, perm.beta_hat)
        self.assertLess(lo, 6.0 / 10_000.0)
        self.assertGreater(hi, 6.0 / 10_000.0)

    def test_within_arm_removes_part_of_city_shift(self):
        arms = np.array(["six", "six", "six", "four", "four", "four"])
        lots = np.array([1000.0, 2000, 3000, 1000, 2000, 3000])
        dose = np.array([0.0, 0.2, 0.4, 0.6, 0.8, 1.0])
        q0, q1 = 8, 8
        pre = np.zeros(6)
        # Pure arm shift (+10/10k in 'six', +0 in 'four') with +4/10k true slope on dose
        arm_shift = np.where(arms == "six", 10.0, 0.0)
        post = lots * q1 * ((arm_shift + 4.0 * dose) / 10_000.0)
        pooled = model.wls_dose(pre, post, q0, q1, lots, dose)
        within = model.within_arm_did(pre, post, q0, q1, lots, dose, arms)
        self.assertLess(pooled["slope_10k"], 0)  # confounded negatively by the 'six' arm jump!
        self.assertAlmostEqual(within["slope_10k"], 4.0, places=9)

    def test_catchup_halflife_recovers_exponential_saturation(self):
        t = np.arange(1, 14, dtype=float)
        pre_gap = 0.2
        post_gaps = pre_gap + 8.0 * (1.0 - 0.5 ** (t / 3.5))
        fit = model.fit_catchup_halflife(pre_gap, post_gaps)
        self.assertAlmostEqual(fit["best_half_life"], 3.5, delta=0.1)
        self.assertAlmostEqual(fit["steady_gain_10k"], 8.0, delta=0.1)


if __name__ == "__main__":
    unittest.main()
