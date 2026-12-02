# Experiments: ideas to consider

Zoning and by-law changes since 2021 that could be tested the way the Sixplex zoning page
(`/experiments/sixplex/`) tests By-law 654-2025: a comparison group, or a clean break in time,
and data the site can get. Listed 25 November 2026; nothing here is decided.

## Strong fits

- [x] **Fourplexes citywide (By-law 474-2023, May 2023), measured by how much the rule changed
  in each area.** Built 1 December 2026 (`/experiments/fourplex/`, `pipeline/fourplex.py`,
  `pipeline/fourplex_insights.py`).
  - What happened on newly unlocked lots (`RD`, `RS`, `RT`, 273,920 Chapter 10 parcels):
    multiplex homes proposed jumped from 28 in 2021 Q2–2023 Q1 to 797 in 2023 Q3–2025 Q2 and
    1,890 through 2026 Q3, passing old-city `R` lots per parcel after mid-2025 (8.9 vs 8.2
    per 10k lots/quarter, behind `RM` at 15.3).
  - Why the neighbourhood comparison (−499 homes, range −831 to −170) failed its checks and
    is published as a failed baseline: `R` and `RM` were already rising faster before 2023
    (early placebo −1.35/10k, ~60% of the headline slope), and By-law 474-2023 also lifted
    unit and floor-space limits in `R` and `RM` right after Bill 23's fee waivers (`RM`
    jumped ×8.2 and `R` ×2.5 in 2023–25).
  - What it shows for Sixplex: inside the 16 four-unit wards, 76% of post-2023 multiplex
    homes sit on newly unlocked `RD/RS/RT` lots, and on those lots proposals show no
    levelling off yet in levels (a four-quarter half-life from May 2023 fits worse on
    levels), whereas on neighbourhood slopes against `R` and `RM` both a four-quarter
    half-life and an instant step sit inside the 90% contour.

- [ ] **Rooming houses legalized citywide (31 March 2024).** Before, multi-tenant houses were
  allowed only in the former city of Toronto and parts of Etobicoke and York; the new rules
  opened up North York, Scarborough, East York and the rest.
  - Comparison: the newly permitted areas against those already permitted, before and after.
  - Data: rooming-house permits are in the permit files ("Boarding/Lodging House",
    "multi-tenant" descriptions); address points carry the former municipality.
  - Catches: licensing began citywide the same day (bundled, like the development charges
    with the sixplex rule); small counts; the old Etobicoke and York boundaries need the
    by-laws the new ones replaced.
  - Sources: [City news release](https://www.toronto.ca/news/city-of-toronto-helps-increase-availability-and-safety-of-multi-tenant-houses-across-toronto/),
    [By-law 157-2023](https://www.toronto.ca/legdocs/bylaws/2023/law0157.pdf).
  - The cheapest of these: it can be built from data the site already has.

- [ ] **Speed cameras banned by the province (14 November 2025).** Toronto's cameras, mostly in
  school zones, were switched off and removed that month.
  - Comparison: collisions near former camera sites against comparable streets that never had
    one, before and after. The staggered rollout since 2020 is a second test, the other way.
  - Data: the serious-injury collision points (in hand, `toronto_ksi_4326.csv`); camera
    locations (to find).
  - Catches: serious collisions are rare; the 2025 police file is due around February 2027,
    and a year after the ban would be more convincing.
  - Sources: [CP24](https://www.cp24.com/local/toronto/2025/11/14/speed-enforcement-cameras-officially-banned-across-ontario/),
    [Ontario](https://www.ontario.ca/page/transportation-safety).

## Later

- [ ] **Townhouses and small apartments on major streets (By-laws 1061-2025 and 1062-2025, in
  force 11 September 2025 after the Ontario Land Tribunal).** Lots fronting a major street
  against the lots behind them on the same blocks. Wait until about late 2027 for enough
  permits. [EHON](https://www.toronto.ca/EHON).

- [ ] **Garden suites (adopted February 2022, in force July 2022).** Citywide, but it mattered
  mainly for lots without a lane, since laneway suites were already allowed: lots without a
  lane against lots with one. The permit files lump laneway and garden suites together, so
  they'd need separating by description or lane adjacency. A provincial regulation
  (O. Reg. 462/24) changed the rules again in November 2024.
  [City news release](https://www.toronto.ca/news/garden-suites-permitted-in-toronto-after-ontario-land-tribunal-dismisses-appeal/).

## Poor fits

- **Rental renovation licence (31 July 2025):** citywide, no comparison group, and its effects
  (N13 notices, evictions) aren't in open data. [City page](https://www.toronto.ca/renovictions).
- **30 km/h local roads:** rolled out street by street with no published district schedule;
  the dates would have to be pieced together from many by-law amendments.

## Method notes for future experiments

Noted 1 December 2026, after the Sixplex and Fourplex pages.

- **Weighting the comparison group (synthetic control) can help where plain difference in
  differences failed, though not with everything that hit both zoning pages.** It failed on
  both because the areas a rule changed (the old city's `R` and `RM`, or `RD`, `RS` and `RT`
  in the suburbs) were already on different paths: Sixplex needed an assumed trend fade and
  Fourplex's regression failed outright. Weighting can match a path before the change. It
  can't separate other changes made on the same dates (Bill 23's fee waivers, wider `R` and
  `RM` limits, development charges, rooming-house licensing), or say when a catch-up from
  near zero will level off.
- **Which candidates it suits.** Garden suites (lane against no lane) and rooming houses
  (old rules against new) follow the old-city seam, so weighting is worth trying, though
  rooming-house permits after March 2024 also mix existing informal houses coming into
  licensing with new supply. Major streets already compares lots on the same block; keep
  that, and leave out the lots right behind a major street, which builders can buy together
  with it. Speed-camera sites were chosen after bad years and the cameras moved every few
  months; match on years before a site was chosen, and keep comparison streets some distance
  away.
- **The two methods need different things, and both require a two-group split.** Moving a
  design like Fourplex's (graded by each area's unlocked share) to either one drops the
  variation in how much each area changed. Synthetic control needs the treated areas' path
  to sit between the comparison areas' paths, level included, so a series near zero before
  the change can't be matched. The synthetic difference in differences allows a gap in level,
  but a series flat at zero then fits anything, and it compares changes in homes, not
  percentages. Choose the scale before fitting.
- **Write the test down first; pre-treatment fit won't be easy and has to be a hard gate.**
  Before looking at "after", put in the docstring: which areas may be in the comparison, the
  scale, the quarters held back (ending before a rule was announced, not just in force), and
  the bar to pass (for example, on the held-back quarters the fit must beat a plain
  comparison and miss by less than half the smallest effect worth publishing). If it fails,
  publish the series alone. Eight quarters of "before" leave about five to fit; say how many
  areas carry the weight, and don't trust a fit much closer than a small count's own noise.
- **Ranges.** A permutation range must rerun every choice, including how the comparison areas
  were picked, under each relabelling, and rank placebos by error after over error before so
  badly matched ones don't widen the band. With 16 comparison wards the smallest possible
  p-value is about 0.06. As on the existing pages, it measures how unusual the treated areas
  are, not chance.
- **Other cities as a comparison** need what the "whole city" note below asks for: no
  rezoning, no Housing Accelerator Fund agreement, and permits that separate small
  multiplexes. Bill 23 allowed three homes a lot across Ontario from November 2022.

## Sixplex page: things to revisit

- [ ] If another ward opts in to six homes, it has to leave the comparison group, and the page
  needs redoing (`SIX` in `pipeline/sixplex.py`).
- [x] The one-year half-life (`HALF_LIFE` in `pipeline/sixplex_insights.py`) is an assumption.
  Checked in `/experiments/fourplex/` (1 December 2026): on newly unlocked suburban lots in the
  16 four-unit wards, proposals show no levelling off yet in levels (a four-quarter half-life
  from May 2023 fits worse on levels), while on neighbourhood slopes against `R` and `RM` both
  `H = 4` and a flat step sit inside the range; noted and cross-linked on both pages while
  leaving `HALF_LIFE = 4` as an explicit assumption in `sixplex_insights.py`.
- [ ] **The catch-up is the weak spot: its rate and its end point are both assumed.** A note;
  this might be its own page, and the method may prove too uncertain to do.
  - The model has one setting, so rate and end point move together (at a one-year half-life
    the eight wards settle at about 56% of their standing at the by-law). The band runs from
    "stops at the by-law" to "full pace": it leaves out a catch-up that gains steam (which
    would make the estimated gain larger) and one that reverses (smaller).
  - An end point would bound it, however fast the catch-up went. The right one is a stock
    ratio, multiplex homes per residential lot, and where each group starts from. (Parity in
    new proposals per house ignores that the old city's suitable lots may already be
    converted while the suburbs' are untouched, so the suburbs could outpace it for years.)
  - The denominator is available: houses by ward from the 2021 Census (single-detached,
    semi-detached, row; the City's Ward Profiles, or `pipeline/demography.py` by
    neighbourhood), or lots from the zoning map.
  - The numerator isn't. The census has no multiplex category: triplexes, fourplexes and
    conversions sit in "apartment in a building of fewer than five storeys" with walk-ups and
    low-rise condos, and "duplex" is mostly houses with a basement suite. MPAC's property codes
    aren't open.
    - The sixteen wards: probably close to knowable. Before 2023 their house lots were mostly
      zoned for detached houses only, so their multiplexes are mainly those in the permits
      since 2000, plus a few that predate the rules.
    - The eight wards: the unknown, a century of conversions from before the permit files.
      Duplex plus under-five-storey homes gives only an upper bound.
  - So the end point would be a range, not a number. Even so, it would replace an assumption
    and give the band an upper side. It shares the zoning and stock data with the fourplex
    test above.
- [ ] **Did the city as a whole gain homes?** Not answerable yet; tried 25 November 2026 and
  judged not publishable.
  - What was tried: each group of wards, and the whole city, against its own trend before the
    by-law (an interrupted time series), with the page's three fades. Over 2025 Q3 to 2026 Q3
    the city came out between about +100 homes (the trend stops at the by-law) and about
    −1,350 (it carries on at full pace); a one-year half-life gave about −750.
  - Why it fails: the sixteen wards were growing about 24% a quarter as fourplexes caught on,
    and how fast that would have levelled off decides the answer. Applied to levels, a
    one-year half-life has the sixteen settle at about three times their pace at the by-law,
    a much stronger assumption than the one the page makes about the gap. A by-law imagined a
    year early gives errors of ×0.73 to ×1.55 under every fade, larger than the effect sought.
  - What it showed: against their own trend the eight wards were about on track, while the
    sixteen fell short every quarter after the by-law. Suites and new houses, which the by-law
    didn't touch, fell short too, consistent with the citywide slowdown commonly reported in
    2025–26. So the page's +252 is the eight wards holding their pace while the rest of the
    city slowed: a gain if the by-law shielded them, little or none if builders moved
    downtown, and the data can't tell these apart.
  - What it would take: a large comparison city with no rezoning and no Housing Accelerator
    Fund agreement, with permits that separate small multiplexes from towers; or a direct
    measure of the slowdown to condition the projection on; or another year or two of permits,
    until the suburbs' fourplex growth has visibly levelled off.
  - Meanwhile: consider a sentence in the page's "What this can't tell you" saying that the
    estimate is against a rest of the city that slowed, and that whether the whole city gained
    depends on why it slowed.
