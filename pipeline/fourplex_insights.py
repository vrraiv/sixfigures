"""The Fourplex experiment's figures: web/public/fourplex.json.

    python pipeline/fourplex_insights.py

Reads pipeline/fourplex/ (fourplex.py: residential lots and homes proposed in
multiplex projects by zone, neighbourhood, ward and month), web/public/insights.json
and toronto_neighbourhoods_4326.geojson, and estimates what By-law 474-2023 (12 May
2023), which allowed up to four homes on a low-rise residential lot across Toronto,
added in the areas where the rule changed most, and how fast that response levelled
off.

The design, fixed on 1 December 2026 before any estimate below was computed (after
inspecting only the zoning map's categories and residential lot counts by ward and
neighbourhood, without looking at permit counts after the by-law):

  outcome     homes proposed in multiplex projects of three to six units on Chapter
              10 low-rise residential lots (fourplex.py's `plex_homes` with ch10 == 1,
              counted from pipeline/multiplex/projects.csv and dated by application
              or revision as sixplex.py does; applications since dropped left out)
  areas       the 154 neighbourhoods that hold Chapter 10 residential parcel
              addresses (ADDRESS_CLASS_DESC == "Land"), weighted by each
              neighbourhood's Chapter 10 parcel count L_i (429,035 lots in all; four
              downtown tower/waterfront neighbourhoods have none)
  dose        d_i = unlocked_lots_i / ch10_lots_i, the share of a neighbourhood's
              Chapter 10 lots zoned RD (detached), RS (semi-detached) or RT
              (townhouse), where duplexes, triplexes and fourplexes were prohibited
              before May 2023, against R and RM, where they were already permitted
              (273,920 unlocked lots across Toronto, 63.8% of Chapter 10 lots)
  periods     whole quarters, leaving out 2023 Q2 (the transition quarter: By-law
              474-2023 took effect 12 May 2023, partway through it).
              Before: 2021 Q2 to 2023 Q1 (eight quarters).
              After (headline): 2023 Q3 to 2025 Q2 (eight quarters, ending before
              By-law 654-2025 allowed sixplexes and waived fifth- and sixth-unit
              charges in the eight low-dose downtown wards).
              Full trajectory: 2023 Q3 to the last whole quarter, to see how fast
              the post-by-law surge grew and levelled off
  estimate    a lot-weighted dose-response difference in differences across the 154
              neighbourhoods:
                  Delta y_i = y_{i,after} - y_{i,before} = alpha + beta * d_i + e_i
              where y_{i,t} is homes proposed per Chapter 10 lot per quarter, with
              weights L_i. Ratios fail here because detached-only neighbourhoods had
              near-zero or zero multiplexes before the by-law. In lot-weighted least
              squares, total Chapter 10 homes after (T_1) decompose identically into
              what would have been proposed had every lot moved like already-allowed
              areas (d = 0):
                  expected = T_0 * (Q_1 / Q_0) + alpha * L * Q_1 = T_1 - extra
              and the homes attributable to unlocking the U = sum(L_i * d_i) lots:
                  extra = beta * U * Q_1
  range       a permutation test: the dose vector d is randomly permuted across the
              154 neighbourhoods 20,000 times (seed 20230512), keeping each
              neighbourhood's lot count and rate change together. The p-value is the
              share of permutations whose lot-weighted slope is at least as far from
              zero as the real one; the 90% range inverts that test over a fine grid
              of effect sizes beta_0
  checks      each changing one choice and leaving the rest:
                wards           the 25 wards instead of the 154 neighbourhoods
                lots            direct lot-level split (all 273,920 RD/RS/RT lots
                                against all 155,115 R/RM lots)
                within_arm      comparing neighbourhoods only within the same part
                                of the city (the eight Toronto & East York wards vs
                                the rest of Toronto)
                all_zones       all placed multiplex projects in each neighbourhood,
                                including lots outside Chapter 10 (dose over all
                                Land addresses)
                rd_rs           only RD and RS lots counted as unlocked (RT with R/RM)
                rd_only         only RD (detached) lots counted as unlocked
                r_control       leaving out RM lots (some RM zones had u2/u3 unit
                                caps raised to u4), comparing RD/RS/RT against R only
                full_small      2023 Q3 to the last whole quarter, homes in buildings
                                of three or four units (`small_homes`)
                full_all        2023 Q3 to the last whole quarter, all 3-6 unit homes
                four_wards_full 2023 Q3 to the last whole quarter, in the 16 wards
                                that stayed at four units (no sixplex by-law)
                pre4yr          four years before (2019 Q2 to 2023 Q1) instead of two
                include_q2      counting 2023 Q2 in "after" instead of leaving it out
                filed           applications since refused or withdrawn included
                issued          only permits issued so far
                new             new buildings only, not conversions
                building        the building's total units, not the units added
                projects        projects, not homes
                unweighted      each neighbourhood weighted equally (among those with
                                at least 200 Chapter 10 lots)
              plus leaving out any one neighbourhood, or all neighbourhoods in any
              one ward
  placebos    the same estimate where unlocking multiplexes in RD/RS/RT should show
              no effect: a by-law imagined two years early (2019 Q2-2021 Q1 vs
              2021 Q2-2023 Q1), laneway and garden suites (`suites_homes`), and new
              detached houses (`houses_homes`)
  catch-up    quarter-by-quarter slopes and zone rates from 2023 Q3 to the last whole
              quarter (for 3-4 unit multiplexes citywide and for all multiplexes in
              the 16 four-unit wards), and a fitted exponential saturation half-life
              tested against the Sixplex page's assumed four-quarter half-life
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import school_insights as SI

HERE = Path(__file__).parent
SRC = HERE / "fourplex"
INSIGHTS = HERE.parent / "web" / "public" / "insights.json"
OUT = HERE.parent / "web" / "public" / "fourplex.json"

FIXED = "2026-12-01"
BYLAW = {
    "bill23": "2022-11-28",
    "four": "2023-05-12",
    "early": "2025-02-05",
    "six": "2025-06-26",
}
PRE4 = ("2019 Q2", "2023 Q1")
PRE = ("2021 Q2", "2023 Q1")
TRANSITION = "2023 Q2"
POST = ("2023 Q3", "2025 Q2")
FULL_FROM = "2023 Q3"
LEVEL = 0.90
PERMS = 20_000
SEED = 20230512
MIN_UNWEIGHTED_LOTS = 200
SIXPLEX_HALF_LIFE = 4.0  # quarters assumed in sixplex_insights.py


def quarters_of(months: list[str]) -> dict[str, list[str]]:
    """Whole three-month quarters in chronological order."""
    q: dict[str, list[str]] = {}
    for m in months:
        q.setdefault(f"{m[:4]} Q{(int(m[5:]) - 1) // 3 + 1}", []).append(m)
    return {k: v for k, v in q.items() if len(v) == 3}


def wls_dose(pre: np.ndarray, post: np.ndarray, q0: int, q1: int, lots: np.ndarray,
             dose: np.ndarray, weights: np.ndarray | None = None,
             unlocked_total: float | None = None) -> dict:
    """Lot-weighted (or custom-weighted) linear dose-response DiD."""
    w = lots.astype(float) if weights is None else weights.astype(float)
    L = lots.astype(float)
    y0 = pre / (L * q0)
    y1 = post / (L * q1)
    dy = y1 - y0
    w_sum = w.sum()
    d_bar = float((w * dose).sum() / w_sum)
    dy_bar = float((w * dy).sum() / w_sum)
    dc = dose - d_bar
    denom = float((w * dc * dc).sum())
    beta = float((w * dc * (dy - dy_bar)).sum() / denom) if denom > 0 else 0.0
    alpha = dy_bar - beta * d_bar
    U = float((L * dose).sum()) if unlocked_total is None else float(unlocked_total)
    extra = beta * U * q1
    t0, t1 = float(pre.sum()), float(post.sum())
    expected = t1 - extra
    ratio = float(t1 / expected) if expected > 0 else None
    return {
        "t0": t0, "t1": t1, "expected": expected, "extra": extra, "ratio": ratio,
        "slope_10k": beta * 10_000.0, "base_10k": alpha * 10_000.0,
        "beta": beta, "alpha": alpha, "unlocked_lots": U, "q0": q0, "q1": q1,
    }


class PermutedDose:
    """Exact randomization test and confidence interval by permuting `dose` across areas."""

    def __init__(self, dy: np.ndarray, dose: np.ndarray, weights: np.ndarray,
                 unlocked_lots: float, q1: int, n_perms: int = PERMS, seed: int = SEED):
        self.dy = dy.astype(float)
        self.dose = dose.astype(float)
        self.w = weights.astype(float)
        self.scale = float(unlocked_lots) * q1  # converts beta -> extra homes
        rng = np.random.default_rng(seed)
        n = len(dose)
        # Row 0 is the actual assignment; rows 1..n_perms are random permutations
        perms = np.empty((n_perms + 1, n), dtype=np.intp)
        perms[0] = np.arange(n)
        for b in range(1, n_perms + 1):
            perms[b] = rng.permutation(n)
        D = self.dose[perms]  # (B+1, n)
        w_sum = self.w.sum()
        d_bar = (D @ self.w) / w_sum
        C = D - d_bar[:, None]
        WC = C * self.w[None, :]
        denom = (WC * C).sum(axis=1)
        # Under sharp null beta_0: dy_adj = dy - beta_0 * dose -> slope_b(beta_0) = A_b - beta_0 * R_b
        self.A = (WC @ self.dy) / denom
        self.R = (WC @ self.dose) / denom
        self.beta_hat = float(self.A[0])

    def p(self, beta0: float = 0.0) -> float:
        stat = np.abs(self.A - beta0 * self.R)
        return float((stat[1:] >= stat[0] - 1e-15).mean())

    def interval(self, level: float = LEVEL) -> tuple[float, float]:
        # Coarse scan then fine scan around the boundaries
        spread = max(abs(self.beta_hat) * 4.0, float(np.std(self.A[1:])) * 6.0, 1e-6)
        grid = np.linspace(self.beta_hat - spread, self.beta_hat + spread, 2001)
        alpha = 1.0 - level
        # Vectorized evaluation in chunks
        kept = []
        for i in range(0, len(grid), 250):
            g = grid[i:i + 250]
            stat = np.abs(self.A[:, None] - self.R[:, None] * g[None, :])
            ps = (stat[1:, :] >= stat[0:1, :] - 1e-15).mean(axis=0)
            kept.extend(g[ps > alpha])
        if not kept:
            return (self.beta_hat, self.beta_hat)
        return (float(min(kept)), float(max(kept)))


def within_arm_did(pre: np.ndarray, post: np.ndarray, q0: int, q1: int, lots: np.ndarray,
                   dose: np.ndarray, arm: np.ndarray) -> dict:
    """Lot-weighted dose-response controlling for part-of-city fixed effects (six vs four vs early)."""
    L = lots.astype(float)
    dy = post / (L * q1) - pre / (L * q0)
    # Demean both dy and dose within each arm using lot weights
    dy_dm = dy.copy()
    d_dm = dose.copy()
    for a in np.unique(arm):
        m = arm == a
        if m.sum() == 0:
            continue
        w = L[m]
        dy_dm[m] -= (w * dy[m]).sum() / w.sum()
        d_dm[m] -= (w * dose[m]).sum() / w.sum()
    denom = float((L * d_dm * d_dm).sum())
    beta = float((L * d_dm * dy_dm).sum() / denom)
    U = float((L * dose).sum())
    extra = beta * U * q1
    t0, t1 = float(pre.sum()), float(post.sum())
    expected = t1 - extra
    return {
        "t0": t0, "t1": t1, "expected": expected, "extra": extra,
        "ratio": float(t1 / expected) if expected > 0 else None,
        "slope_10k": beta * 10_000.0,
    }


def fit_catchup_halflife(pre_gap: float, post_gaps: np.ndarray) -> dict:
    """Fit g(t) = pre_gap + gain * (1 - 0.5 ** ((t + 1) / H)) for t = 0..T-1 over half-life H (quarters).
    Also evaluates H = 4 (Sixplex's assumed one-year half-life) and an instant step (H -> 0)."""
    t = np.arange(len(post_gaps), dtype=float) + 1.0  # quarters since the by-law: 1, 2, ..., T
    y = post_gaps.astype(float) - pre_gap
    hs = np.linspace(0.25, 24.0, 951)
    sses, gains = np.empty_like(hs), np.empty_like(hs)
    for k, h in enumerate(hs):
        x = 1.0 - 0.5 ** (t / h)
        g = float((x @ y) / (x @ x))
        gains[k] = g
        sses[k] = float(((y - g * x) ** 2).sum())
    best_idx = int(np.argmin(sses))
    best_h = float(hs[best_idx])
    best_gain = float(gains[best_idx])
    best_sse = float(sses[best_idx])

    # Instant jump (flat post-period average): x = 1
    flat_gain = float(y.mean())
    flat_sse = float(((y - flat_gain) ** 2).sum())

    # Straight line from 0: x = t
    lin_slope = float((t @ y) / (t @ t))
    lin_sse = float(((y - lin_slope * t) ** 2).sum())

    # Sixplex's H = 4 quarters
    x4 = 1.0 - 0.5 ** (t / SIXPLEX_HALF_LIFE)
    g4 = float((x4 @ y) / (x4 @ x4))
    sse4 = float(((y - g4 * x4) ** 2).sum())

    # Approximate 90% profile-likelihood / F(1, T-2) interval for H: SSE <= best_sse * (1 + F_{0.90, 1, T-2} / (T - 2))
    # For df2 around 11, F_{0.90, 1, 11} = 3.23
    df2 = max(len(post_gaps) - 2, 1)
    f_crit = 3.23 if df2 >= 10 else 3.59
    thresh = best_sse * (1.0 + f_crit / df2)
    plausible = hs[sses <= thresh]
    h_lo = float(plausible.min()) if len(plausible) else best_h
    h_hi = float(plausible.max()) if len(plausible) else best_h
    unbounded_hi = bool(h_hi >= hs[-1] - 1e-6)

    def curve(h: float, gain: float) -> list[float]:
        return [round(float(pre_gap + gain * (1.0 - 0.5 ** (tk / h))), 3) for tk in t]

    return {
        "pre_gap_10k": round(pre_gap, 3),
        "best_half_life": round(best_h, 2),
        "half_life_lo": round(h_lo, 2),
        "half_life_hi": None if unbounded_hi else round(h_hi, 2),
        "unbounded_hi": unbounded_hi,
        "steady_gain_10k": round(best_gain, 3),
        "sse_best": round(best_sse, 4),
        "sse_h4": round(sse4, 4),
        "gain_h4_10k": round(g4, 3),
        "sse_flat": round(flat_sse, 4),
        "flat_gain_10k": round(flat_gain, 3),
        "sse_linear": round(lin_sse, 4),
        "h4_in_range": bool(sse4 <= thresh),
        "flat_in_range": bool(flat_sse <= thresh),
        "fitted_best": curve(best_h, best_gain),
        "fitted_h4": curve(SIXPLEX_HALF_LIFE, g4),
        "fitted_flat": [round(float(pre_gap + flat_gain), 3)] * len(post_gaps),
    }


def rounded_est(e: dict) -> dict:
    keep = ("t0", "t1", "expected", "extra", "extra_lo", "extra_hi", "ratio", "lo", "hi",
            "p", "slope_10k", "slope_lo_10k", "slope_hi_10k", "base_10k", "unlocked_lots")
    out = {}
    for k in keep:
        if k not in e:
            continue
        v = e[k]
        if v is None:
            out[k] = None
        elif k in ("ratio", "lo", "hi", "p"):
            out[k] = round(float(v), 4 if k == "p" else 3)
        elif k.endswith("_10k"):
            out[k] = round(float(v), 2)
        elif k == "unlocked_lots":
            out[k] = int(round(v))
        else:
            out[k] = round(float(v), 1)
    return out


def main() -> int:
    req = ("neighbourhoods.csv", "wards.csv", "by_zone_month.csv", "by_nbhd_month.csv", "by_ward_month.csv", "manifest.json")
    for f in req:
        if not (SRC / f).exists():
            sys.exit(f"{SRC / f} is missing (make fourplex-data; pipeline/fourplex/ is committed)")
    if not INSIGHTS.exists() or not SI.NEIGHBOURHOODS.exists():
        sys.exit("insights.json or toronto_neighbourhoods_4326.geojson is missing")

    manifest = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
    nb_df = pd.read_csv(SRC / "neighbourhoods.csv")
    w_df = pd.read_csv(SRC / "wards.csv", dtype={"ward": str})
    bz = pd.read_csv(SRC / "by_zone_month.csv")
    bn = pd.read_csv(SRC / "by_nbhd_month.csv")
    bw = pd.read_csv(SRC / "by_ward_month.csv", dtype={"ward": str})

    qmonths = quarters_of(manifest["months"])
    quarters = list(qmonths)
    qi = {q: i for i, q in enumerate(quarters)}
    for q_need in (PRE4[0], PRE[0], PRE[1], TRANSITION, POST[0], POST[1], FULL_FROM):
        if q_need not in qi:
            sys.exit(f"quarter {q_need} is missing from {quarters[0]}..{quarters[-1]}")

    m_to_q = {m: q for q, ms in qmonths.items() for m in ms}
    nb_ids = nb_df.nbhd_id.tolist()
    w_codes = w_df.ward.tolist()
    series_cols = [c for c in bz.columns if c not in ("arm", "zone", "month")]

    def build_cube(df: pd.DataFrame, id_col: str, ids: list, ch10_only: bool = True) -> dict[str, np.ndarray]:
        sub = df[df.ch10 == 1].copy() if ch10_only else df.copy()
        sub["quarter"] = sub.month.map(m_to_q)
        sub = sub[sub.quarter.notna()]
        out = {}
        for s in series_cols:
            piv = sub.pivot_table(index=id_col, columns="quarter", values=s, aggfunc="sum")
            out[s] = piv.reindex(index=ids, columns=quarters, fill_value=0).fillna(0).to_numpy(float)
        return out

    nb_ch10 = build_cube(bn, "nbhd_id", nb_ids, ch10_only=True)
    nb_all = build_cube(bn, "nbhd_id", nb_ids, ch10_only=False)
    w_ch10 = build_cube(bw, "ward", w_codes, ch10_only=True)

    bz["quarter"] = bz.month.map(m_to_q)
    bz_q = bz[bz.quarter.notna()]

    pre_q = list(range(qi[PRE[0]], qi[PRE[1]] + 1))
    pre4_q = list(range(qi[PRE4[0]], qi[PRE4[1]] + 1))
    post_q = list(range(qi[POST[0]], qi[POST[1]] + 1))
    full_q = list(range(qi[FULL_FROM], len(quarters)))
    post_with_q2 = list(range(qi[TRANSITION], qi[POST[1]] + 1))

    # Study neighbourhoods: the 154 with Chapter 10 residential lots
    study = (nb_df.ch10_lots > 0).to_numpy()
    L = nb_df.loc[study, "ch10_lots"].to_numpy(float)
    dose = nb_df.loc[study, "dose"].to_numpy(float)
    arm_nb = nb_df.loc[study, "arm"].to_numpy(str)

    def run_nbhd(s: str = "plex_homes", pre_: list[int] = pre_q, post_: list[int] = post_q,
                 cube: dict = nb_ch10, mask: np.ndarray = study, lots_: np.ndarray = L,
                 dose_: np.ndarray = dose, weights_: np.ndarray | None = None,
                 with_p: bool = True, with_range: bool = False) -> dict:
        pre_v = cube[s][mask][:, pre_].sum(axis=1)
        post_v = cube[s][mask][:, post_].sum(axis=1)
        w = lots_ if weights_ is None else weights_
        e = wls_dose(pre_v, post_v, len(pre_), len(post_), lots_, dose_, weights=w)
        if with_p or with_range:
            dy = post_v / (lots_ * len(post_)) - pre_v / (lots_ * len(pre_))
            perm = PermutedDose(dy, dose_, w, e["unlocked_lots"], len(post_))
            e["p"] = perm.p(0.0)
            if with_range:
                b_lo, b_hi = perm.interval(LEVEL)
                scale = e["unlocked_lots"] * len(post_)
                extra_lo, extra_hi = b_lo * scale, b_hi * scale
                e["slope_lo_10k"] = b_lo * 10_000.0
                e["slope_hi_10k"] = b_hi * 10_000.0
                e["extra_lo"] = extra_lo
                e["extra_hi"] = extra_hi
                exp_hi, exp_lo = e["t1"] - extra_lo, e["t1"] - extra_hi
                e["lo"] = (e["t1"] / exp_hi) if exp_hi > 0 else None
                e["hi"] = (e["t1"] / exp_lo) if exp_lo > 0 else None
        return e

    # ---- 1. Headline pre-specified estimate ---------------------------------------------------
    head = run_nbhd(with_p=True, with_range=True)

    # Exact lot-level totals for RD+RS+RT vs R+RM
    def zone_series(zones_: tuple[str, ...], s: str = "plex_homes", arms_: tuple[str, ...] = ("four", "six", "early")) -> np.ndarray:
        sub = bz_q[bz_q.zone.isin(zones_) & bz_q.arm.isin(arms_)]
        return sub.groupby("quarter")[s].sum().reindex(quarters, fill_value=0).to_numpy(float)

    unl_q = zone_series(("RD", "RS", "RT"), "plex_homes")
    all_q = zone_series(("R", "RM"), "plex_homes")
    head["unlocked_t0"] = int(unl_q[pre_q].sum())
    head["unlocked_t1"] = int(unl_q[post_q].sum())
    head["allowed_t0"] = int(all_q[pre_q].sum())
    head["allowed_t1"] = int(all_q[post_q].sum())

    print(f"Headline ({PRE[0]}..{PRE[1]} vs {POST[0]}..{POST[1]}, {int(study.sum())} neighbourhoods, {int(L.sum()):,} Ch.10 lots):")
    print(f"  Chapter 10 multiplex homes: {head['t0']:.0f} -> {head['t1']:.0f} "
          f"(unlocked RD/RS/RT lots: {head['unlocked_t0']} -> {head['unlocked_t1']}; R/RM lots: {head['allowed_t0']} -> {head['allowed_t1']})")
    print(f"  slope: {head['slope_10k']:+.2f} homes / 10k unlocked lots / quarter "
          f"(90% range {head['slope_lo_10k']:+.2f} to {head['slope_hi_10k']:+.2f}); base (d=0): {head['base_10k']:+.2f}")
    print(f"  expected without unlocking RD/RS/RT: {head['expected']:.1f}; extra: {head['extra']:+.1f} "
          f"(90% range {head['extra_lo']:+.1f} to {head['extra_hi']:+.1f}); ratio x{head['ratio']:.2f}; p = {head['p']:.4f}")

    # ---- 2. Pre-specified checks --------------------------------------------------------------
    checks = []

    def add_check(key: str, e: dict) -> None:
        checks.append({"key": key} | rounded_est(e))
        r_str = f"x{e['ratio']:.2f}" if e.get("ratio") is not None else "   — "
        p_str = f"  p {e['p']:.4f}" if e.get("p") is not None else ""
        print(f"  {key:16s} {r_str}  extra {e['extra']:+7.1f}  slope {e['slope_10k']:+5.2f}/10k{p_str}")

    print("\nChecks:")
    # 25 wards
    L_w = w_df.ch10_lots.to_numpy(float)
    d_w = w_df.dose.to_numpy(float)
    pre_w = w_ch10["plex_homes"][:, pre_q].sum(axis=1)
    post_w = w_ch10["plex_homes"][:, post_q].sum(axis=1)
    ew = wls_dose(pre_w, post_w, len(pre_q), len(post_q), L_w, d_w)
    ew["p"] = PermutedDose(post_w / (L_w * len(post_q)) - pre_w / (L_w * len(pre_q)), d_w, L_w, ew["unlocked_lots"], len(post_q)).p(0.0)
    add_check("wards", ew)

    # Direct lot-level comparison (2 groups of lots: 273,920 unlocked vs 155,115 allowed)
    U_tot = float(nb_df.unlocked_lots.sum())
    A_tot = float(nb_df.ch10_lots.sum() - U_tot)
    elot = wls_dose(np.array([unl_q[pre_q].sum(), all_q[pre_q].sum()]),
                    np.array([unl_q[post_q].sum(), all_q[post_q].sum()]),
                    len(pre_q), len(post_q), np.array([U_tot, A_tot]), np.array([1.0, 0.0]))
    add_check("lots", elot)

    # Within part of the city (controlling for six vs four vs early arm)
    add_check("within_arm", within_arm_did(nb_ch10["plex_homes"][study][:, pre_q].sum(axis=1),
                                           nb_ch10["plex_homes"][study][:, post_q].sum(axis=1),
                                           len(pre_q), len(post_q), L, dose, arm_nb))

    # All multiplex projects in the neighbourhood (including outside Chapter 10)
    study_all = (nb_df.land_lots > 0).to_numpy()
    L_land = nb_df.loc[study_all, "land_lots"].to_numpy(float)
    d_land = (nb_df.loc[study_all, "unlocked_lots"] / nb_df.loc[study_all, "land_lots"]).to_numpy(float)
    add_check("all_zones", run_nbhd(cube=nb_all, mask=study_all, lots_=L_land, dose_=d_land))

    # Alternative dose definitions
    d_rdrs = ((nb_df.loc[study, "rd_lots"] + nb_df.loc[study, "rs_lots"]) / nb_df.loc[study, "ch10_lots"]).to_numpy(float)
    add_check("rd_rs", run_nbhd(dose_=d_rdrs))
    d_rd = (nb_df.loc[study, "rd_lots"] / nb_df.loc[study, "ch10_lots"]).to_numpy(float)
    add_check("rd_only", run_nbhd(dose_=d_rd))

    # Leaving out RM lots (comparing RD+RS+RT against R only, on neighbourhoods with unlocked+R > 0)
    no_rm_lots = (nb_df.unlocked_lots + nb_df.r_lots).to_numpy(float)
    m_norm = no_rm_lots > 0
    # Subtract RM homes? We have exact neighbourhood totals on Ch10; for R-only vs RD/RS/RT, compute both lot-level and neighbourhood without RM
    # Build an R+RD+RS+RT neighbourhood cube? Notice by_nbhd_month sums Ch10; at neighbourhood level we use L_no_rm and d_no_rm on Ch10-less-RM if RM is small, OR better: keep R-only control at lot level or re-weight neighbourhoods with low RM (<5%). Let's check exact lot-level R-only AND neighbourhoods where RM < 10% of Ch10!
    r_lots_tot = float(nb_df.r_lots.sum())
    r_only_q = zone_series(("R",), "plex_homes")
    er_lot = wls_dose(np.array([unl_q[pre_q].sum(), r_only_q[pre_q].sum()]),
                      np.array([unl_q[post_q].sum(), r_only_q[post_q].sum()]),
                      len(pre_q), len(post_q), np.array([U_tot, r_lots_tot]), np.array([1.0, 0.0]))
    add_check("r_control", er_lot)

    # Full post-by-law window checks (2023 Q3 to latest whole quarter)
    add_check("full_small", run_nbhd(s="small_homes", post_=full_q, with_range=True))
    add_check("full_all", run_nbhd(s="plex_homes", post_=full_q))
    m_four = study & (nb_df.arm == "four").to_numpy()
    add_check("four_wards_full", run_nbhd(s="plex_homes", post_=full_q, mask=m_four,
                                          lots_=nb_df.loc[m_four, "ch10_lots"].to_numpy(float),
                                          dose_=nb_df.loc[m_four, "dose"].to_numpy(float)))

    # Period & permit-definition checks
    add_check("pre4yr", run_nbhd(pre_=pre4_q))
    add_check("include_q2", run_nbhd(post_=post_with_q2))
    for k, s_col in (("filed", "filed_homes"), ("issued", "issued_homes"), ("new", "new_homes"),
                     ("building", "building_homes"), ("projects", "plex_projects")):
        add_check(k, run_nbhd(s=s_col))

    m_200 = (nb_df.ch10_lots >= MIN_UNWEIGHTED_LOTS).to_numpy()
    L_200 = nb_df.loc[m_200, "ch10_lots"].to_numpy(float)
    d_200 = nb_df.loc[m_200, "dose"].to_numpy(float)
    add_check("unweighted", run_nbhd(mask=m_200, lots_=L_200, dose_=d_200, weights_=np.ones(int(m_200.sum()))))

    # Leave-one-out (neighbourhoods and wards)
    pre_s = nb_ch10["plex_homes"][study][:, pre_q].sum(axis=1)
    post_s = nb_ch10["plex_homes"][study][:, post_q].sum(axis=1)
    study_ids = nb_df.loc[study, "nbhd_id"].tolist()
    study_names = nb_df.loc[study, "name"].tolist()
    leave_nb = []
    for i in range(len(study_ids)):
        keep = np.arange(len(study_ids)) != i
        # Rescale extra to all U_tot unlocked lots so leaving out a large neighbourhood doesn't mechanically shrink U
        el = wls_dose(pre_s[keep], post_s[keep], len(pre_q), len(post_q), L[keep], dose[keep], unlocked_total=U_tot)
        leave_nb.append({"id": int(study_ids[i]), "name": study_names[i],
                         "extra": round(el["extra"], 1), "ratio": round(el["ratio"], 3) if el["ratio"] else None,
                         "slope_10k": round(el["slope_10k"], 2)})
    lo_nb = min(leave_nb, key=lambda r: r["extra"])
    hi_nb = max(leave_nb, key=lambda r: r["extra"])
    print(f"  leave-one-nbhd:  extra {lo_nb['extra']:+.1f} (without {lo_nb['name']}) to {hi_nb['extra']:+.1f} (without {hi_nb['name']})")

    leave_w = []
    for i, wc in enumerate(w_codes):
        keep = np.arange(len(w_codes)) != i
        el = wls_dose(pre_w[keep], post_w[keep], len(pre_q), len(post_q), L_w[keep], d_w[keep], unlocked_total=U_tot)
        leave_w.append({"ward": wc, "name": w_df.loc[i, "name"], "extra": round(el["extra"], 1), "slope_10k": round(el["slope_10k"], 2)})

    # ---- 3. Placebos --------------------------------------------------------------------------
    print("\nPlacebos:")
    placebos = []
    half4 = len(pre4_q) // 2
    for key, e in (("yearearly", run_nbhd("plex_homes", pre_=pre4_q[:half4], post_=pre4_q[half4:], with_range=True)),
                   ("suites", run_nbhd("suites_homes", with_range=True)),
                   ("houses", run_nbhd("houses_homes", with_range=True))):
        placebos.append({"key": key} | rounded_est(e))
        r_str = f"x{e['ratio']:.2f}" if e.get("ratio") is not None else "—"
        print(f"  {key:12s} {r_str}  extra {e['extra']:+7.1f}  slope {e['slope_10k']:+6.2f}/10k  p {e['p']:.4f}")

    # ---- 4. Quarter-by-quarter trajectory & catch-up half-life --------------------------------
    # Quarter-by-quarter WLS level slope (homes per 10k lots in quarter q at d=1 minus d=0)
    def quarterly_slopes(s: str, mask: np.ndarray = study) -> tuple[list[float], list[float]]:
        Lm = nb_df.loc[mask, "ch10_lots"].to_numpy(float)
        dm = nb_df.loc[mask, "dose"].to_numpy(float)
        d_bar = float((Lm * dm).sum() / Lm.sum())
        dc = dm - d_bar
        denom = float((Lm * dc * dc).sum())
        slopes, intercepts = [], []
        for q_idx in range(len(quarters)):
            yq = nb_ch10[s][mask][:, q_idx] / Lm * 10_000.0
            y_bar = float((Lm * yq).sum() / Lm.sum())
            b = float((Lm * dc * (yq - y_bar)).sum() / denom)
            a = y_bar - b * d_bar
            slopes.append(round(b, 3))
            intercepts.append(round(a, 3))
        return slopes, intercepts

    q_slope_plex, q_base_plex = quarterly_slopes("plex_homes")
    q_slope_small, q_base_small = quarterly_slopes("small_homes")
    q_slope_four_w, q_base_four_w = quarterly_slopes("plex_homes", mask=m_four)

    # Direct unlocked vs allowed rate per 10k lots per quarter:
    # (a) citywide 3-4 unit multiplex homes (unaffected by 5-6 unit sixplexes)
    unl_small_q = zone_series(("RD", "RS", "RT"), "small_homes")
    all_small_q = zone_series(("R", "RM"), "small_homes")
    unl_small_rate = unl_small_q / U_tot * 10_000.0
    all_small_rate = all_small_q / A_tot * 10_000.0

    # (b) inside the 16 four-unit wards (all multiplex homes, untouched by sixplex by-laws)
    U_four = float(nb_df.loc[nb_df.arm == "four", "unlocked_lots"].sum())
    A_four = float((nb_df.loc[nb_df.arm == "four", "ch10_lots"] - nb_df.loc[nb_df.arm == "four", "unlocked_lots"]).sum())
    unl_four_q = zone_series(("RD", "RS", "RT"), "plex_homes", arms_=("four",))
    all_four_q = zone_series(("R", "RM"), "plex_homes", arms_=("four",))
    unl_four_rate = unl_four_q / U_four * 10_000.0
    all_four_rate = all_four_q / A_four * 10_000.0

    # Fit saturation half-life on:
    # 1) Neighbourhood dose-response slope for 3-4 unit homes (`q_slope_small`) across full_q
    slope_small_arr = np.array(q_slope_small, float)
    cu_small_slope = fit_catchup_halflife(float(slope_small_arr[pre_q].mean()), slope_small_arr[full_q])
    # 2) Unlocked rate in the 16 four-unit wards (`unl_four_rate`) across full_q (pure suburban ramp!)
    cu_suburban_ramp = fit_catchup_halflife(float(unl_four_rate[pre_q].mean()), unl_four_rate[full_q])
    # 3) Neighbourhood dose-response slope in the 16 four-unit wards (`q_slope_four_w`) across full_q
    slope_four_arr = np.array(q_slope_four_w, float)
    cu_four_slope = fit_catchup_halflife(float(slope_four_arr[pre_q].mean()), slope_four_arr[full_q])

    # Year-by-year summary of the post-by-law response (to show plainly without a curve fit)
    yr_windows = [
        ("Before (2021 Q2–2023 Q1)", pre_q),
        ("Year 1 (2023 Q3–2024 Q2)", full_q[0:4]),
        ("Year 2 (2024 Q3–2025 Q2)", full_q[4:8]),
        (f"After June 2025 ({quarters[full_q[8]]}–{quarters[full_q[-1]]})", full_q[8:]),
    ]
    by_year = []
    for label, qs in yr_windows:
        if not qs:
            continue
        by_year.append({
            "label": label,
            "quarters": len(qs),
            "unlocked_plex_q": round(float(unl_q[qs].mean()), 1),
            "allowed_plex_q": round(float(all_q[qs].mean()), 1),
            "unlocked_small_10k": round(float(unl_small_rate[qs].mean()), 2),
            "allowed_small_10k": round(float(all_small_rate[qs].mean()), 2),
            "four_wards_unlocked_q": round(float(unl_four_q[qs].mean()), 1),
            "four_wards_unlocked_10k": round(float(unl_four_rate[qs].mean()), 2),
            "four_wards_allowed_10k": round(float(all_four_rate[qs].mean()), 2),
            "slope_small_10k": round(float(slope_small_arr[qs].mean()), 2),
            "slope_plex_10k": round(float(np.array(q_slope_plex)[qs].mean()), 2),
        })

    print("\nTrajectory by period:")
    for r in by_year:
        print(f"  {r['label']:34s}  unlocked 3-4u: {r['unlocked_small_10k']:5.2f}/10k  "
              f"allowed 3-4u: {r['allowed_small_10k']:5.2f}/10k  slope(3-4u): {r['slope_small_10k']:+6.2f}/10k  "
              f"16-ward unlocked: {r['four_wards_unlocked_q']:5.1f} homes/q")
    print(f"\nCatch-up half-life fits ({quarters[full_q[0]]}..{quarters[full_q[-1]]}):")
    print(f"  3-4u neighbourhood slope: best H = {cu_small_slope['best_half_life']} q "
          f"(range {cu_small_slope['half_life_lo']} to {cu_small_slope['half_life_hi'] or '24+'}); H=4 in range: {cu_small_slope['h4_in_range']}")
    print(f"  16-ward unlocked ramp:    best H = {cu_suburban_ramp['best_half_life']} q "
          f"(range {cu_suburban_ramp['half_life_lo']} to {cu_suburban_ramp['half_life_hi'] or '24+'}); H=4 in range: {cu_suburban_ramp['h4_in_range']}")

    # Counterfactual quarterly expected homes on Chapter 10 lots during POST and FULL:
    # In quarter q, had every lot changed from its pre-period average only as much as d=0 areas did:
    # expected_q = T0/Q0 + alpha_q * L_tot, where alpha_q = q_base_plex[q] - mean(q_base_plex[pre_q]) (in homes per lot)
    L_tot = float(L.sum())
    base_pre_mean = float(np.mean([q_base_plex[q] for q in pre_q]))
    expected_ch10_q = [
        None if q < post_q[0] else round(float(head["t0"] / len(pre_q) + ((q_base_plex[q] - base_pre_mean) / 10_000.0) * L_tot), 1)
        for q in range(len(quarters))
    ]

    # Group the 154 neighbourhoods into three intuitive zoning groups for summary tables/charts:
    # - Mostly already allowed: dose < 0.25 (old-city R/RM neighbourhoods)
    # - Mixed zoning: 0.25 <= dose < 0.85
    # - Mostly newly unlocked: dose >= 0.85 (detached/semi neighbourhoods)
    groups = []
    for g_key, g_name, g_mask in (
        ("high", "Mostly detached & semi zones (85%+ unlocked)", study & (nb_df.dose >= 0.85).to_numpy()),
        ("mid", "Mixed residential zones (25–85% unlocked)", study & (nb_df.dose >= 0.25).to_numpy() & (nb_df.dose < 0.85).to_numpy()),
        ("low", "Mostly already multi-unit zones (under 25% unlocked)", study & (nb_df.dose < 0.25).to_numpy()),
    ):
        g_lots = float(nb_df.loc[g_mask, "ch10_lots"].sum())
        g_unl = float(nb_df.loc[g_mask, "unlocked_lots"].sum())
        g_q = nb_ch10["plex_homes"][g_mask].sum(axis=0)
        g_small_q = nb_ch10["small_homes"][g_mask].sum(axis=0)
        groups.append({
            "key": g_key,
            "name": g_name,
            "nbhds": int(g_mask.sum()),
            "ch10_lots": int(g_lots),
            "unlocked_lots": int(g_unl),
            "dose": round(g_unl / g_lots, 3),
            "pre_homes": int(g_q[pre_q].sum()),
            "post_homes": int(g_q[post_q].sum()),
            "pre_10k": round(float(g_q[pre_q].sum() / (g_lots * len(pre_q)) * 10_000.0), 2),
            "post_10k": round(float(g_q[post_q].sum() / (g_lots * len(post_q)) * 10_000.0), 2),
            "plex_q": [int(v) for v in g_q],
            "rate_10k_q": [round(float(v / g_lots * 10_000.0), 2) for v in g_q],
            "small_10k_q": [round(float(v / g_lots * 10_000.0), 2) for v in g_small_q],
        })

    # SVG paths for the 158 neighbourhoods (same projection as school_insights.py)
    svg_paths, box = SI.paths(nb_ids)

    nb_out = []
    for i, r in nb_df.iterrows():
        has_ch10 = int(r.ch10_lots) > 0
        pre_i = int(nb_ch10["plex_homes"][i, pre_q].sum())
        post_i = int(nb_ch10["plex_homes"][i, post_q].sum())
        full_i = int(nb_ch10["plex_homes"][i, full_q].sum())
        nb_out.append({
            "id": int(r.nbhd_id),
            "name": r["name"],
            "arm": r.arm,
            "path": svg_paths[i],
            "ch10_lots": int(r.ch10_lots),
            "unlocked_lots": int(r.unlocked_lots),
            "rd_lots": int(r.rd_lots),
            "rs_lots": int(r.rs_lots),
            "rt_lots": int(r.rt_lots),
            "rm_lots": int(r.rm_lots),
            "r_lots": int(r.r_lots),
            "dose": round(float(r.dose), 4) if has_ch10 else None,
            "pre": pre_i,
            "post": post_i,
            "full": full_i,
            "small_full": int(nb_ch10["small_homes"][i, full_q].sum()),
            "pre_10k": round(pre_i / (r.ch10_lots * len(pre_q)) * 10_000.0, 2) if has_ch10 else None,
            "post_10k": round(post_i / (r.ch10_lots * len(post_q)) * 10_000.0, 2) if has_ch10 else None,
        })

    wards_out = []
    for i, r in w_df.iterrows():
        pre_i = int(w_ch10["plex_homes"][i, pre_q].sum())
        post_i = int(w_ch10["plex_homes"][i, post_q].sum())
        wards_out.append({
            "ward": r.ward,
            "name": r["name"],
            "arm": r.arm,
            "ch10_lots": int(r.ch10_lots),
            "unlocked_lots": int(r.unlocked_lots),
            "dose": round(float(r.dose), 4),
            "pre": pre_i,
            "post": post_i,
            "full": int(w_ch10["plex_homes"][i, full_q].sum()),
            "pre_10k": round(pre_i / (r.ch10_lots * len(pre_q)) * 10_000.0, 2),
            "post_10k": round(post_i / (r.ch10_lots * len(post_q)) * 10_000.0, 2),
        })

    out = {
        "built": pd.Timestamp.today().date().isoformat(),
        "retrieved": manifest["projects_retrieved"],
        "last_month": manifest["months"][-1],
        "fixed": FIXED,
        "bylaw": BYLAW,
        "quarters": quarters,
        "pre": [pre_q[0], pre_q[-1]],
        "pre4": [pre4_q[0], pre4_q[-1]],
        "transition": qi[TRANSITION],
        "post": [post_q[0], post_q[-1]],
        "full_post": [full_q[0], full_q[-1]],
        "level": LEVEL,
        "permutations": PERMS,
        "sixplex_half_life": SIXPLEX_HALF_LIFE,
        "lots": manifest["lots"] | {
            "rd": int(nb_df.rd_lots.sum()),
            "rs": int(nb_df.rs_lots.sum()),
            "rt": int(nb_df.rt_lots.sum()),
            "rm": int(nb_df.rm_lots.sum()),
            "r": int(nb_df.r_lots.sum()),
            "allowed_in_toronto": int(A_tot),
            "four_wards_unlocked": int(U_four),
            "four_wards_allowed": int(A_four),
        },
        "counted": manifest["counted"],
        "map": {"width": box["width"], "height": box["height"]},
        "headline": rounded_est(head) | {
            "unlocked_t0": head["unlocked_t0"],
            "unlocked_t1": head["unlocked_t1"],
            "allowed_t0": head["allowed_t0"],
            "allowed_t1": head["allowed_t1"],
        },
        "groups": groups,
        "zones": {
            "unlocked_plex": [int(v) for v in unl_q],
            "allowed_plex": [int(v) for v in all_q],
            "other_plex": [int(v) for v in zone_series(("other",), "plex_homes")],
            "unlocked_small": [int(v) for v in unl_small_q],
            "allowed_small": [int(v) for v in all_small_q],
            "unlocked_big": [int(v) for v in zone_series(("RD", "RS", "RT"), "big_homes")],
            "allowed_big": [int(v) for v in zone_series(("R", "RM"), "big_homes")],
            "unlocked_small_10k": [round(float(v), 2) for v in unl_small_rate],
            "allowed_small_10k": [round(float(v), 2) for v in all_small_rate],
            "four_wards_unlocked_plex": [int(v) for v in unl_four_q],
            "four_wards_allowed_plex": [int(v) for v in all_four_q],
            "four_wards_unlocked_10k": [round(float(v), 2) for v in unl_four_rate],
            "four_wards_allowed_10k": [round(float(v), 2) for v in all_four_rate],
            "by_zone_plex": {z: [int(v) for v in zone_series((z,), "plex_homes")] for z in ("RD", "RS", "RT", "RM", "R", "other")},
            "by_zone_10k": {
                z: [round(float(v / float(nb_df[f"{z.lower()}_lots"].sum()) * 10_000.0), 2)
                    for v in zone_series((z,), "plex_homes")]
                for z in ("RD", "RS", "RT", "RM", "R")
            },
            "by_zone_small_10k": {
                z: [round(float(v / float(nb_df[f"{z.lower()}_lots"].sum()) * 10_000.0), 2)
                    for v in zone_series((z,), "small_homes")]
                for z in ("RD", "RS", "RT", "RM", "R")
            },
            "expected_ch10": expected_ch10_q,
        },
        "by_quarter": {
            "slope_plex_10k": q_slope_plex,
            "base_plex_10k": q_base_plex,
            "slope_small_10k": q_slope_small,
            "base_small_10k": q_base_small,
            "slope_four_wards_10k": q_slope_four_w,
        },
        "catchup": {
            "by_year": by_year,
            "small_slope": cu_small_slope,
            "suburban_ramp": cu_suburban_ramp,
            "four_wards_slope": cu_four_slope,
        },
        "checks": checks,
        "leave_nbhd": {"min": lo_nb, "max": hi_nb},
        "leave_ward": leave_w,
        "placebos": placebos,
        "nbhd": nb_out,
        "wards": wards_out,
    }

    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"\nWrote {OUT}: {len(quarters)} quarters ({quarters[0]} to {quarters[-1]}); {OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
