"""The Fourplex experiment: lot-weighted linear difference in differences, normal-equation
decomposition, Monte Carlo permutation p-values and range, within-arm demeaning, catch-up
half-life curve, whole-quarter filtering, and permit placement (fourplex.py, fourplex_insights.py).

    python -m unittest discover -s pipeline/tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import fourplex  # noqa: E402
import fourplex_insights as model  # noqa: E402


class FourplexModel(unittest.TestCase):
    lots = np.array([2000.0, 4000, 1000, 3000, 5000, 1500])
    dose = np.array([0.0, 0.25, 0.5, 0.75, 1.0, 1.0])

    def test_arm_of_wards_and_zone_groups(self):
        self.assertEqual(fourplex.arm_of("04"), "six")
        self.assertEqual(fourplex.arm_of("23"), "early")
        self.assertEqual(fourplex.arm_of("02"), "four")
        z = pd.Series(["RD", "RS", "RT", "R", "RM", "other", None])
        self.assertEqual(list(fourplex.zone_group_of(z)),
                         ["unlocked", "unlocked", "unlocked", "R", "RM", "other", "other"])

    def test_quarters_of_drops_partial_quarter(self):
        months = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]
        self.assertEqual(list(model.quarters_of(months)), ["2026 Q2", "2026 Q3"])

    def test_locate_permits_prefers_geo_id_then_address_then_other(self):
        by_id = pd.DataFrame({"nbhd_id": [10], "ward": ["04"], "zone": ["R"]}, index=["999"])
        by_addr = pd.DataFrame({"nbhd_id": [20], "ward": ["02"], "zone": ["RD"]}, index=["15 MAIN|ST|W"])
        df = pd.DataFrame({
            "GEO_ID": ["999.0", "", "000"],
            "STREET_NUM": ["1", "15B", "88"],
            "STREET_NAME": ["Queen", "Main", "Nowhere"],
            "STREET_TYPE": ["St", "St", "Rd"],
            "STREET_DIRECTION": ["W", "W", ""],
        })
        loc = fourplex.locate_permits(df, by_id, by_addr)
        self.assertEqual(list(loc.zone), ["R", "RD", "other"])
        self.assertEqual(list(loc.addr_nbhd.iloc[:2]), [10, 20])
        self.assertTrue(pd.isna(loc.addr_nbhd.iloc[2]))
        self.assertEqual(list(loc.matched), [True, True, False])

    def test_zero_pre_counts_work_and_normal_equation_matches_expected(self):
        # Detached-only neighbourhoods often had 0 multiplexes before May 2023.
        # Test the independent WLS normal-equation identity: expected == T0*(Q1/Q0) + alpha*L*Q1
        pre = np.array([16.0, 24, 4, 0, 0, 0])
        post = np.array([48.0, 88, 28, 72, 160, 48])
        q0, q1 = 8, 5
        e = model.wls_dose(pre, post, q0=q0, q1=q1, lots=self.lots, dose=self.dose)
        self.assertAlmostEqual(e["t0"], pre.sum())
        self.assertAlmostEqual(e["t1"], post.sum())
        normal_eq_expected = pre.sum() * (q1 / q0) + e["alpha"] * self.lots.sum() * q1
        self.assertAlmostEqual(e["expected"], normal_eq_expected, places=9)

    def test_linear_dose_effect_is_recovered_exact(self):
        q0, q1 = 8, 8
        pre = self.lots * q0 * (2.0 / 10_000.0)
        post = self.lots * q1 * ((2.0 + 3.0 + 5.0 * self.dose) / 10_000.0)
        e = model.wls_dose(pre, post, q0, q1, self.lots, self.dose)
        self.assertAlmostEqual(e["base_10k"], 3.0, places=9)
        self.assertAlmostEqual(e["slope_10k"], 5.0, places=9)
        unlocked = (self.lots * self.dose).sum()
        self.assertAlmostEqual(e["extra"], 5.0 / 10_000.0 * unlocked * q1, places=9)

    def test_permutation_p_is_positive_and_interval_holds_the_true_slope(self):
        rng = np.random.default_rng(42)
        lots = rng.integers(500, 4000, size=30).astype(float)
        dose = np.linspace(0.0, 1.0, 30)
        # Even an overwhelming signal gives p >= 1 / (B + 1), never 0.0
        dy = (2.0 + 50.0 * dose) / 10_000.0
        perm_extreme = model.PermutedDose(dy, dose, lots, n_perms=500, seed=7)
        self.assertGreaterEqual(perm_extreme.p(0.0), 1 / 501 - 1e-12)
        self.assertGreater(perm_extreme.p(0.0), 0.0)

        dy_noisy = (2.0 + 6.0 * dose + rng.normal(0, 0.4, size=30)) / 10_000.0
        perm = model.PermutedDose(dy_noisy, dose, lots, n_perms=2000, seed=7)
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
        arm_shift = np.where(arms == "six", 10.0, 0.0)
        post = lots * q1 * ((arm_shift + 4.0 * dose) / 10_000.0)
        pooled = model.wls_dose(pre, post, q0, q1, lots, dose)
        within = model.within_arm_did(pre, post, q0, q1, lots, dose, arms)
        self.assertLess(pooled["slope_10k"], 0)
        self.assertAlmostEqual(within["slope_10k"], 4.0, places=9)

    def test_catchup_halflife_recovers_exponential_saturation_and_flags_linear(self):
        t = np.arange(1, 14, dtype=float)
        pre_gap = 0.2
        post_gaps = pre_gap + 8.0 * (1.0 - 0.5 ** (t / 3.5))
        fit = model.fit_catchup_halflife(pre_gap, post_gaps)
        self.assertFalse(fit["linear_fits_better"])
        self.assertAlmostEqual(fit["best_half_life"], 3.5, delta=0.1)
        self.assertAlmostEqual(fit["steady_gain_10k"], 8.0, delta=0.1)

        # Pure straight line: linear_fits_better is True and steady_gain_10k is None
        lin_gaps = pre_gap + 1.5 * t
        fit_lin = model.fit_catchup_halflife(pre_gap, lin_gaps)
        self.assertTrue(fit_lin["linear_fits_better"])
        self.assertIsNone(fit_lin["steady_gain_10k"])

        # Instant step: flat_fits_better is True and best_half_life is None
        flat_gaps = np.full_like(t, pre_gap + 5.0)
        fit_flat = model.fit_catchup_halflife(pre_gap, flat_gaps)
        self.assertTrue(fit_flat["flat_fits_better"])
        self.assertIsNone(fit_flat["best_half_life"])
        self.assertTrue(fit_flat["unbounded_lo"])


if __name__ == "__main__":
    unittest.main()
