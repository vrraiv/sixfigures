// The Fourplex zoning experiment: what By-law 474-2023 (May 2023: up to four homes on low-rise
// residential lots across Toronto) did across residential zones, why our pre-specified baseline
// failed its checks, and how fast the suburban surge levelled off, from fourplex.json
// (pipeline/fourplex_insights.py, whose docstring records the pre-specified design).
import "./style.css";
import { $, COLORS, escapeHTML, loadFailed, loadJSON } from "./catalogue.js";
import { chart, initPick, initTip, key } from "./charts.js";
import { buildToc, nbMap } from "./nbtools.js";

const D = await loadJSON(`/fourplex.json?v=${__FOURPLEX_VERSION__}`).catch(loadFailed);
const BYLAW_474 = `<a href="https://www.toronto.ca/legdocs/bylaws/2023/law0474.pdf">By-law 474-2023</a>`;
const BYLAW_654 = `<a href="https://www.toronto.ca/legdocs/bylaws/2025/law0654.pdf">By-law 654-2025</a>`;
const LIGHT = COLORS[1], MID = COLORS[2], BLUE = COLORS[3], DARK = COLORS[5], ORANGE = "#c2410c", MUTED = "#8a8a84";

const Q = D.quarters, [P0, P1] = D.pre, TR = D.transition, [A0, A1] = D.post, [F0, F1] = D.full_post;
const H = D.headline, Z = D.zones, L = D.lots, CU = D.catchup;
const nPre = P1 - P0 + 1, nPost = A1 - A0 + 1, nFull = F1 - F0 + 1, nLate = F1 - A1;

// ---- words and numbers ----------------------------------------------------------------------------------------
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen"];
const word = (n) => WORDS[n] ?? String(n);
const fmtN = (v) => (v == null ? "—" : (Math.round(v) + 0).toLocaleString("en-CA"));
const fmt1 = (v) => (v == null ? "—" : v.toFixed(1));
const fmt2 = (v) => (v == null ? "—" : v.toFixed(2));
const signed = (v) => (v == null ? "—" : `${Math.round(v) < 0 ? "−" : Math.round(v) > 0 ? "+" : ""}${Math.abs(Math.round(v)).toLocaleString("en-CA")}`);
const signedRate = (v) => (v == null ? "—" : `${v < -0.005 ? "−" : v > 0.005 ? "+" : ""}${Math.abs(v).toFixed(2)}`);
const fmtX = (r) => (r == null ? "—" : `×${r.toFixed(2)}`);
const about = (v) => fmtN(Math.round(Math.abs(v) / 10) * 10);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const qStart = (q) => `${MONTHS[(+q.at(-1) - 1) * 3]} ${q.slice(0, 4)}`, qEnd = (q) => `${MONTHS[+q.at(-1) * 3 - 1]} ${q.slice(0, 4)}`;
const day = (iso) => `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const before = `${qStart(Q[P0])} to ${qEnd(Q[P1])}`, after = `${qStart(Q[A0])} to ${qEnd(Q[A1])}`, fullAfter = `${qStart(Q[F0])} to ${qEnd(Q[F1])}`;
const sumSlice = (vs, a, b) => vs.slice(a, b + 1).reduce((s, v) => s + (v ?? 0), 0);
const check = (k) => D.checks.find((c) => c.key === k), placebo = (k) => D.placebos.find((c) => c.key === k);

const from = Q.indexOf("2021 Q1") < 0 ? 0 : Q.indexOf("2021 Q1");
const cut = (vs) => vs.slice(from);
const marks = [
  { at: TR - from + 0.5, label: "Four-home rule" },
  { at: A1 + 1 - from, label: "Six homes (8 wards)" },
];

const unlFull = sumSlice(Z.unlocked_plex, F0, F1), allFull = sumSlice(Z.allowed_plex, F0, F1);
const ch10Full = unlFull + allFull;
const rdLateRate = sumSlice(Z.by_zone_plex.RD, A1 + 1, F1) / (L.rd * nLate) * 10000;
const rLateRate = sumSlice(Z.by_zone_plex.R, A1 + 1, F1) / (L.r * nLate) * 10000;
const studyNbhds = D.nbhd.filter((n) => n.dose != null);

initTip();

// ---- 1. The short answer --------------------------------------------------------------------------------------
function renderAnswer() {
  const unlMult = Math.round(H.unlocked_t1 / Math.max(H.unlocked_t0, 1));
  const failCount = D.placebos.filter((p) => p.p != null && p.p < 0.1).length;
  $("answer").innerHTML = `<p class="sx-head">Builders moved onto newly unlocked detached-house lots on a large scale — ${fmtN(unlFull)} homes proposed since May 2023, up from ${fmtN(H.unlocked_t0)} in the two years before — while our pre-specified baseline failed its own tests and cannot isolate how many are extra citywide.</p>
    <p>In May 2023 Toronto legalized duplexes, triplexes and fourplexes across every low-rise residential zone (${BYLAW_474}). On the ${fmtN(L.unlocked_lots_in_toronto)} house lots where multiplexes had been banned — detached (<code>RD</code>), semi-detached (<code>RS</code>) and townhouse (<code>RT</code>) zones — builders went from proposing <b>${fmtN(H.unlocked_t0)} multiplex homes</b> in the two years before to <b>${fmtN(H.unlocked_t1)} in the first two years after</b> (${unlMult} times as many), and <b>${fmtN(unlFull)} over the ${word(nFull)} quarters to ${Q[F1]}</b>.</p>
    <p>Before computing any result, we set up a comparison across Toronto's ${studyNbhds.length} residential neighbourhoods to ask how many of those homes would not have been proposed without unlocking those lots, using <code>R</code> and <code>RM</code> zones (where multiplexes were already listed as permitted) as the baseline. That comparison gave <b>${signed(H.extra)} homes</b> (90% range ${signed(H.extra_lo)} to ${signed(H.extra_hi)}), and failed ${failCount === 3 ? "all three" : word(failCount)} of its placebo tests. Why: <code>R</code> and <code>RM</code> were not untreated — the same by-law lifted unit and floor-space caps in them right after provincial Bill 23 waived development charges, so builders already working in <code>R</code> and <code>RM</code> surged first (${fmtN(H.allowed_t0)} to ${fmtN(H.allowed_t1)} homes) while detached-house suburbs took three years to ramp up and overtake <code>R</code> per lot.</p>
    <p>Even without a clean citywide baseline, the zoning map answers both questions that brought us here from the <a href="/experiments/sixplex/">Sixplex zoning</a> experiment: the suburban rise since 2023 really is newly unlocked detached lots, and more than three years in it still has not levelled off.</p>`;

  const card = (name, v, note) => `<div class="card static"><span class="card-name">${name}</span><span class="card-value">${v}</span><span class="card-delta">${note}</span></div>`;
  $("cards").innerHTML = [
    card("Homes on newly unlocked lots", fmtN(unlFull), `since May 2023 (${fmtN(H.unlocked_t1)} in the first two years, up from ${fmtN(H.unlocked_t0)} in the two years before)`),
    card("Pre-specified estimate (failed tests)", signed(H.extra), `range ${signed(H.extra_lo)} to ${signed(H.extra_hi)}: R & RM surged first, and ${failCount === 3 ? "all three" : word(failCount)} placebos fail`),
    card("Detached (RD) vs old-city R by 2026", `${fmt1(rdLateRate)} vs ${fmt1(rLateRate)}`, `homes per 10,000 lots a quarter over ${qStart(Q[A1 + 1])} to ${qEnd(Q[F1])}`),
  ].join("");

  $("answer-fig").innerHTML = `<h3 class="sub-h">Homes proposed in multiplexes on low-rise residential lots, every three months</h3>`
    + chart({
      labels: cut(Q),
      bars: [
        { name: "On newly unlocked lots (RD, RS, RT)", color: BLUE, values: cut(Z.unlocked_plex) },
        { name: "On lots where multiplexes were already listed (R, RM)", color: LIGHT, values: cut(Z.allowed_plex) },
      ],
      fmt: fmtN,
      marks,
      height: 220,
    })
    + key([
      ["Newly unlocked lots: detached, semi-detached & townhouse zones (RD, RS, RT)", BLUE],
      ["Zones that already listed multiplexes (R, RM)", LIGHT],
    ])
    + `<figcaption>Dwelling units added on building permits for 3–6 unit multiplexes inside Chapter 10 residential zones (${fmtN(ch10Full)} homes since ${qStart(Q[F0])}; another ${fmtN(sumSlice(Z.other_plex, F0, F1))} were on mixed-use avenues or outside By-law 569-2013).</figcaption>`;
}

// ---- 2. What changed: map of the 158 neighbourhoods by share unlocked -----------------------------------------
let picked = null;
function renderWhat() {
  const unlPct = Math.round((L.unlocked_lots_in_toronto / L.ch10_lots_in_toronto) * 100);
  const noCh10 = D.nbhd.length - studyNbhds.length;
  $("what-lede").innerHTML = `<p>Before May 2023, Chapter 10 of Toronto's Zoning By-law 569-2013 split low-rise residential streets into five zones. Three of them — <b><code>RD</code></b> (detached, ${fmtN(L.rd)} parcel addresses), <b><code>RS</code></b> (semi-detached, ${fmtN(L.rs)}) and <b><code>RT</code></b> (townhouse, ${fmtN(L.rt)}) — prohibited duplexes, triplexes and fourplexes. Together they hold <b>${fmtN(L.unlocked_lots_in_toronto)} lots (${unlPct}% of Chapter 10)</b>, mostly in Etobicoke, North York, Scarborough and East York, plus enclaves like Rosedale and Lawrence Park.</p>
    <p>The other two — <b><code>R</code></b> (${fmtN(L.r)} lots, mostly in the old city of Toronto) and <b><code>RM</code></b> (${fmtN(L.rm)} lots, concentrated in York, southern Etobicoke and parts of North York) — already listed duplexes, triplexes and fourplexes. Our test asked whether neighbourhoods where the by-law unlocked a larger share of lots gained correspondingly more multiplex homes per lot.</p>`;

  const EDGES = [0.1, 0.4, 0.7, 0.9, 0.98];
  const fill = (i) => {
    const d = D.nbhd[i].dose;
    if (d == null) return null;
    return COLORS[EDGES.filter((e) => d >= e).length];
  };
  const tip = (i) => {
    const n = D.nbhd[i];
    if (n.dose == null) return `<b>${n.name}</b><br>No Chapter 10 low-rise residential lots (high-rise or mixed-use zoning)`;
    return `<b>${n.name}</b><br>Newly unlocked lots (RD, RS, RT): <b>${(n.dose * 100).toFixed(0)}%</b> (${fmtN(n.unlocked_lots)} of ${fmtN(n.ch10_lots)} Chapter 10 lots)<br>Multiplex homes a quarter: <b>${(n.pre / nPre).toFixed(1)}</b> before, <b>${(n.post / nPost).toFixed(1)}</b> in 2023–25, <b>${((n.full - n.post) / nLate).toFixed(1)}</b> since mid-2025`;
  };
  const fig = $("nb-map"), bar = $("nb-bar");
  fig.innerHTML = nbMap(D.nbhd, D.map, fill, tip, "Toronto's 158 neighbourhoods shaded by the share of low-rise residential lots newly unlocked for multiplexes in May 2023");
  initPick(fig, bar, () => picked, (i) => { picked = i; }, () => "", D.nbhd.map((n) => n.name));

  const labels = ["Under 10%", "10–40%", "40–70%", "70–90%", "90–98%", "98–100%"];
  $("map-key").innerHTML = labels.map((l, k) => `<li><span class="key-sq" style="background:${COLORS[k]}"></span>${l} unlocked</li>`).join("")
    + `<li><span class="key-sq" style="background:repeating-linear-gradient(45deg,#f0f0ec 0 3px,#c9c9c3 3px 5px)"></span>No Chapter 10 lots (${word(noCh10)})</li>`;
  $("map-note").innerHTML = `Share of each neighbourhood's ${fmtN(L.ch10_lots_in_toronto)} Chapter 10 parcel addresses zoned RD, RS or RT. Select a neighbourhood to inspect its figures.`;
}

// ---- 3. Builders moved onto detached lots — after R and RM moved first ----------------------------------------
function renderCame() {
  const rmPre = sumSlice(Z.by_zone_plex.RM, P0, P1), rmPost = sumSlice(Z.by_zone_plex.RM, A0, A1);
  const rPre = sumSlice(Z.by_zone_plex.R, P0, P1), rPost = sumSlice(Z.by_zone_plex.R, A0, A1);
  const rdPre = sumSlice(Z.by_zone_plex.RD, P0, P1), rdPost = sumSlice(Z.by_zone_plex.RD, A0, A1), rdLate = sumSlice(Z.by_zone_plex.RD, A1 + 1, F1);

  $("came-lede").innerHTML = `<p>Put each zone on the same footing — homes proposed per 10,000 lots each quarter — and both halves of what happened after May 2023 stand out at once.</p>
    <p>Before the by-law, detached-house zones (<code>RD</code>) saw almost nothing: ${fmtN(rdPre)} multiplex homes across ${fmtN(L.rd)} lots in two full years (${fmt2(rdPre / (L.rd * nPre) * 10000)} per 10,000 lots a quarter), each needing a variance. In the very first whole quarter after the by-law (<code>${Q[A0]}</code>), <code>RD</code> jumped tenfold, and kept climbing: ${fmtN(rdPost)} homes in the first two years, and another ${fmtN(rdLate)} in the ${word(nLate)} quarters since — overtaking old-city <code>R</code> lots per parcel in 2026.</p>
    <p>At the same time, <b><code>RM</code> and <code>R</code> did not sit still</b>. <code>RM</code> jumped eightfold (${fmtN(rmPre)} to ${fmtN(rmPost)} homes) and <code>R</code> rose two-and-a-half-fold (${fmtN(rPre)} to ${fmtN(rPost)}). Even where multiplexes were already a listed building type, ${BYLAW_474} raised old two- and three-unit caps (<code>u2</code>/<code>u3</code>) in <code>RM</code> to four, exempted multiplexes from restrictive floor-space-index (<code>FSI</code>) limits, and allowed multiple front doors — months after Ontario's Bill 23 waived municipal development charges on second and third units. Builders already active in <code>RM</code> and <code>R</code> neighbourhoods used those loosened rules immediately.</p>`;

  $("came-fig").innerHTML = `<h3 class="sub-h">Homes proposed per 10,000 lots in each zone, every three months</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: "RD (detached zones, newly unlocked)", color: BLUE, values: cut(Z.by_zone_10k.RD) },
        { name: "RM (multi-unit zones: u2/u3 & FSI caps lifted)", color: ORANGE, values: cut(Z.by_zone_10k.RM) },
        { name: "R (old-city residential: FSI & door rules lifted)", color: DARK, dash: true, values: cut(Z.by_zone_10k.R) },
      ],
      fmt: fmt2,
      marks,
      height: 220,
    })
    + key([
      ["RD: detached-house zones (230,434 lots, newly unlocked)", BLUE, "line"],
      ["RM: multi-unit residential (53,334 lots; unit & FSI caps lifted)", ORANGE, "line"],
      ["R: old-city residential (101,781 lots; FSI & entrance rules lifted; sixplexes from June 2025)", DARK, "line"],
    ])
    + `<figcaption>Quarterly multiplex homes added per 10,000 parcel addresses in the three largest Chapter 10 zones (RS and RT are in the table below).</figcaption>`;

  const zRows = [
    ["RD", "Detached-house", "Detached house only (unlocked)", L.rd],
    ["RS", "Semi-detached", "Detached or semi only (unlocked)", L.rs],
    ["RT", "Townhouse", "Townhouses, detached, semi (unlocked)", L.rt],
    ["RM", "Residential Multiple", "Multiplexes listed; u2/u3 & FSI caps lifted", L.rm],
    ["R", "Residential (old city)", "Multiplexes listed; FSI lifted; 6 homes in 2025", L.r],
  ];
  $("zone-tbl").innerHTML = `<thead><tr><th class="txt">Zone</th><th class="txt">Rule before May 2023</th><th>Lots</th><th>Homes, 2021–23</th><th>Homes, 2023–25</th><th>Homes, ${Q[A1 + 1]}–${Q[F1]}</th><th>Per 10k lots/q, before → 2023–25 → since</th></tr></thead><tbody>`
    + zRows.map(([z, label, rule, lots]) => {
      const s = Z.by_zone_plex[z];
      const a = sumSlice(s, P0, P1), b = sumSlice(s, A0, A1), c = sumSlice(s, A1 + 1, F1);
      const r0 = a / (lots * nPre) * 10000, r1 = b / (lots * nPost) * 10000, r2 = c / (lots * nLate) * 10000;
      return `<tr><th><code>${z}</code> · ${label}</th><td class="txt">${rule}</td><td>${fmtN(lots)}</td><td>${fmtN(a)}</td><td>${fmtN(b)}</td><td>${fmtN(c)}</td><td>${fmt2(r0)} → ${fmt2(r1)} → <b>${fmt2(r2)}</b></td></tr>`;
    }).join("")
    + `</tbody><caption>Parcel addresses (<code>Land</code>) and multiplex homes added in each Chapter 10 zone across ${before} (${nPre} quarters), ${after} (${nPost} quarters), and ${qStart(Q[A1 + 1])} to ${qEnd(Q[F1])} (${nLate} quarters).</caption>`;
}

// ---- 4. Why the pre-specified baseline failed -----------------------------------------------------------------
function renderWhy() {
  const [gHigh, gMid, gLow] = D.groups;
  const rCtrl = check("r_control"), fullSm = check("full_small");
  $("why-lede").innerHTML = `<p>In our pre-specified design, fixed on ${day(D.fixed)} before computing any result, we measured the first two years after the by-law (${after}, stopping before June 2025's sixplex rule) against the two years before (${before}). Across the ${studyNbhds.length} neighbourhoods weighted by their Chapter 10 lots, each 100-point shift from <code>R/RM</code> to newly unlocked <code>RD/RS/RT</code> lots went with <b>${signedRate(H.slope_10k)} fewer homes per 10,000 lots a quarter</b> (where <code>R/RM</code> rose ${signedRate(H.base_10k)}), or <b>${signed(H.extra)} homes</b> against that baseline.</p>
    <p>Taking that negative number literally would mean legalizing fourplexes on detached lots prevented nearly 500 homes on detached lots — where proposals rose from ${fmtN(H.unlocked_t0)} to ${fmtN(H.unlocked_t1)}. What actually failed is the assumption that <code>R</code> and <code>RM</code> were standing still:</p>
    <ul>
      <li><b>Both sides of the comparison got a rule change at once.</b> Dropping <code>RM</code> (where <code>u2</code> and <code>u3</code> unit caps were lifted to four) shrinks the gap by more than two-thirds, from ${signed(H.extra)} to ${signed(rCtrl.extra)} homes. Extending the window through ${Q[F1]} for 3–4 unit buildings shrinks the slope from ${signedRate(H.slope_10k)} to ${signedRate(fullSm.slope_10k)} per 10,000 lots (${signed(fullSm.extra)} homes, indistinguishable from zero at <i>p</i> = ${(fullSm.p * 100).toFixed(0)}%) as detached suburbs caught up.</li>
      <li><b>All three placebo tests fail in the same negative direction.</b> Imagining the by-law two years early gives <b>${signed(placebo("yearearly").extra)}</b> homes; laneway and garden suites give <b>${signed(placebo("suites").extra)}</b>; new detached houses give <b>${signed(placebo("houses").extra)}</b>. In per-lot levels, old-city <code>R</code> streets already had rising infill and laneways before 2023, while higher interest rates after 2022 hit custom detached rebuilds on suburban <code>RD</code> lots.</li>
    </ul>`;

  $("groups-fig").innerHTML = `<h3 class="sub-h">Neighbourhoods grouped by zoning: 3–4 unit multiplex homes per 10,000 lots, by quarter</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: gHigh.name, color: BLUE, values: cut(gHigh.small_10k_q) },
        { name: gMid.name, color: ORANGE, values: cut(gMid.small_10k_q) },
        { name: gLow.name, color: DARK, dash: true, values: cut(gLow.small_10k_q) },
      ],
      fmt: fmt2,
      marks,
      height: 210,
    })
    + key([
      [`${gHigh.name} (${gHigh.nbhds} neighbourhoods, ${fmtN(gHigh.ch10_lots)} lots)`, BLUE, "line"],
      [`${gMid.name} (${gMid.nbhds} neighbourhoods, ${fmtN(gMid.ch10_lots)} lots)`, ORANGE, "line"],
      [`${gLow.name} (${gLow.nbhds} neighbourhoods, ${fmtN(gLow.ch10_lots)} lots)`, DARK, "line"],
    ])
    + `<figcaption>Homes in buildings of up to four units per 10,000 Chapter 10 lots. Mostly detached neighbourhoods started at zero, lagged in 2023–24, and caught up to old-city neighbourhoods by 2026.</figcaption>`;

  $("why-after").innerHTML = `<p>Because every residential zone in Toronto was touched at once by ${BYLAW_474} and Bill 23's fee waivers, Toronto's own zones cannot say how many of the ${fmtN(ch10Full)} Chapter 10 multiplex homes proposed since May 2023 would have been proposed without the by-law. Answering that citywide question would need permit records of comparable detail from large Ontario cities whose zoning differed.</p>`;
}

// ---- 5. What this settles for the Sixplex experiment: the suburban catch-up -----------------------------------
function renderCatchup() {
  const unl16Pre = sumSlice(Z.four_wards_unlocked_plex, P0, P1);
  const unl16Full = sumSlice(Z.four_wards_unlocked_plex, F0, F1);
  const all16Full = sumSlice(Z.four_wards_allowed_plex, F0, F1);
  const tot16Full = unl16Full + all16Full;
  const unlShare16 = Math.round((unl16Full / tot16Full) * 100);
  const ramp = CU.suburban_ramp;
  const yr = CU.by_year;

  // Build fitted lines aligned with cut(Q) for 16-ward unlocked homes per quarter
  const padPre = Array(F0 - from).fill(null);
  const fitBestHomes = [...padPre, ...ramp.fitted_best.map((r) => +(r * L.four_wards_unlocked / 10000).toFixed(1))];
  const fitH4Homes = [...padPre, ...ramp.fitted_h4.map((r) => +(r * L.four_wards_unlocked / 10000).toFixed(1))];

  $("catchup-lede").innerHTML = `<p>We ran this experiment first because the <a href="/experiments/sixplex/">Sixplex zoning</a> page needed it. When Toronto allowed sixplexes in eight downtown wards in June 2025 (${BYLAW_654}), the other sixteen suburban wards were already climbing fast against the downtown wards. The Sixplex headline (+250 extra homes) assumed that suburban catch-up was a genuine 2023 zoning effect whose pace would halve every four quarters (one year).</p>
    <p>Looking inside <b>those sixteen four-unit wards alone</b> — where sixplex zoning never intervened, so all ${word(nFull)} quarters from ${qStart(Q[F0])} to ${qEnd(Q[F1])} are under the four-home rule — tests both parts directly:</p>
    <ol class="sx-steps">
      <li><b>The suburban surge really is newly unlocked detached and semi-detached lots.</b> Of the ${fmtN(tot16Full)} Chapter 10 multiplex homes proposed in the sixteen wards since May 2023, <b>${fmtN(unl16Full)} (${unlShare16}%)</b> sit on <code>RD</code>, <code>RS</code> and <code>RT</code> lots that banned multiplexes before May 2023 (up from ${fmtN(unl16Pre)} in the two years before).</li>
      <li><b>Three years in, that detached-lot ramp has not levelled off as fast as a one-year half-life.</b> On newly unlocked lots in the sixteen wards, proposals averaged <b>${fmt1(yr[0].four_wards_unlocked_q)}</b> homes a quarter before the by-law, <b>${fmt1(yr[1].four_wards_unlocked_q)}</b> in Year 1, <b>${fmt1(yr[2].four_wards_unlocked_q)}</b> in Year 2, and <b>${fmt1(yr[3].four_wards_unlocked_q)}</b> since June 2025 — while <code>R</code> and <code>RM</code> lots in the same sixteen wards flattened around 40 to 65 homes a quarter from 2024 on.</li>
    </ol>`;

  $("catchup-fig").innerHTML = `<h3 class="sub-h">Inside the sixteen four-home wards: homes proposed by quarter, and how fast the ramp slows</h3>`
    + chart({
      labels: cut(Q),
      bars: [
        { name: "Newly unlocked lots (RD, RS, RT) in the 16 wards", color: BLUE, values: cut(Z.four_wards_unlocked_plex) },
        { name: "R & RM lots in the 16 wards", color: LIGHT, values: cut(Z.four_wards_allowed_plex) },
      ],
      lines: [
        { name: "Best saturation fit on unlocked lots (still climbing)", color: DARK, values: fitBestHomes },
        { name: "One-year half-life curve (4 quarters, as Sixplex assumed)", color: ORANGE, dash: true, values: fitH4Homes },
      ],
      fmt: fmtN,
      marks: [{ at: TR - from + 0.5, label: "Four-home rule" }],
      height: 220,
    })
    + key([
      ["Newly unlocked lots (RD, RS, RT) in the 16 wards", BLUE],
      ["R & RM lots in the 16 wards", LIGHT],
      ["Fitted path on unlocked lots (half-life at least 5.6 quarters)", DARK, "line"],
      ["If the unlocked-lot ramp had halved its pace every year (4 quarters)", ORANGE, "line"],
    ])
    + `<figcaption>The 16 wards left at four units (${fmtN(L.four_wards_unlocked)} newly unlocked lots, ${fmtN(L.four_wards_allowed)} R & RM lots). The orange dashed curve fits a four-quarter half-life to the unlocked-lot ramp; actual 2026 proposals sit well above it.</figcaption>`;

  const hRange = ramp.half_life_hi == null ? `${ramp.half_life_lo} quarters or longer` : `${ramp.half_life_lo} to ${ramp.half_life_hi} quarters`;
  $("catchup-after").innerHTML = `<p>Fitting a saturating curve to unlocked suburban lots puts the half-life of the ramp at <b>${hRange}</b>, ruling out a four-quarter plateau on levels. On the <a href="/experiments/sixplex/">Sixplex page</a>, a suburban catch-up that slows more gradually than a one-year half-life moves the sixplex estimate toward the upper half of its sensitivity band (between +250 and +310 homes, rather than the +100 if the catch-up had already stopped by June 2025).</p>`;
}

// ---- 6. What this can't tell you ------------------------------------------------------------------------------
function renderCant() {
  $("cant").innerHTML = [
    `<b>How many total homes Toronto gained from the by-law.</b> Because ${BYLAW_474} and provincial Bill 23 changed permissions and fees in <code>R</code> and <code>RM</code> zones at the same time as in <code>RD</code>, <code>RS</code> and <code>RT</code>, no zone inside Toronto is an untouched control.`,
    `<b>Whether the homes get built.</b> Building permits record applications and issued permits, not finished homes ready to move into.`,
    `<b>How many replaced single-detached rebuilds.</b> A fourplex built on a suburban <code>RD</code> lot where a custom single-family house would otherwise have replaced a bungalow adds three net homes, not four.`,
    `<b>Projects outside the 3–6 unit multiplex list.</b> Secondary suites inside a house and standalone laneway or garden suites are separate categories on permits.`,
    `<b>Anything about rents, prices or who lives in them.</b> Permit records carry unit counts and descriptions, not tenure or asking rents.`,
  ].map((t) => `<li>${t}</li>`).join("");
}

// ---- 7. Technical appendix ------------------------------------------------------------------------------------
function renderAppendix() {
  // 7a. How the pre-specified estimate was made
  $("est").innerHTML = `<p>Every neighbourhood <i>i</i> of the ${studyNbhds.length} with Chapter 10 residential parcel addresses has a lot count <i>L<sub>i</sub></i> (totalling ${fmtN(L.ch10_lots_in_toronto)}) and a zoning dose <i>d<sub>i</sub></i>: the share of those lots in <code>RD</code>, <code>RS</code> or <code>RT</code> (${fmtN(L.unlocked_lots_in_toronto)} unlocked lots in all). Ratios divide by zero where detached-only neighbourhoods had no multiplexes before May 2023, so the pre-specified estimator works in quarterly homes per lot:</p>
    <ol class="sx-steps">
      <li><b>Rate change.</b> For each neighbourhood, <i>&Delta;y<sub>i</sub></i> is homes proposed per Chapter 10 lot per quarter in ${after} (${nPost} quarters) minus the same in ${before} (${nPre} quarters), leaving out <code>${Q[TR]}</code> (the by-law took effect ${day(D.bylaw.four)}, mid-quarter).</li>
      <li><b>Lot-weighted line.</b> Fitting <i>&Delta;y<sub>i</sub> = &alpha; + &beta; d<sub>i</sub></i> with weights <i>L<sub>i</sub></i> gives <i>&alpha;</i> = <b>${signedRate(H.base_10k)}</b> homes per 10,000 lots a quarter at <i>d</i> = 0, and <i>&beta;</i> = <b>${signedRate(H.slope_10k)}</b> at <i>d</i> = 1.</li>
      <li><b>Exact decomposition.</b> In lot-weighted least squares, total Chapter 10 homes after (${fmtN(H.t1)}) split identically into <code>expected</code> (${fmtN(H.expected)}, had every lot changed like <i>d</i> = 0) plus <code>extra</code> = <i>&beta; &times; U &times; Q<sub>1</sub></i> = <b>${signed(H.extra)}</b> homes.</li>
      <li><b>Permutation range.</b> Permuting the dose vector <i>d</i> across the ${studyNbhds.length} neighbourhoods ${D.permutations.toLocaleString("en-CA")} times gives <i>p</i> = ${(H.p * 100).toFixed(1)}% and a ${Math.round(D.level * 100)}% range of <b>${signed(H.extra_lo)} to ${signed(H.extra_hi)}</b> homes (${signedRate(H.slope_lo_10k)} to ${signedRate(H.slope_hi_10k)} per 10,000 unlocked lots a quarter).</li>
    </ol>
    <figure class="panel"><h3 class="sub-h">Quarter-by-quarter neighbourhood slope (homes per 10,000 lots at 100% unlocked minus 0% unlocked)</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: "3–4 unit multiplexes (all 154 neighbourhoods)", color: BLUE, values: cut(D.by_quarter.slope_small_10k) },
        { name: "All 3–6 unit multiplexes", color: MUTED, dash: true, values: cut(D.by_quarter.slope_plex_10k) },
      ],
      fmt: signedRate,
      marks,
      height: 190,
    })
    + key([
      ["Buildings of 3–4 units (unaffected by 5–6 unit sixplexes)", BLUE, "line"],
      ["All 3–6 unit multiplexes", MUTED, "line"],
    ])
    + `<figcaption>A negative value means 0%-unlocked (R/RM) neighbourhoods proposed more homes per 10,000 lots that quarter than 100%-unlocked (RD/RS/RT) neighbourhoods. Notice the dip in 2024 when R and RM surged first, then the return toward zero (and above zero in ${Q[F1 - 1]}–${Q[F1]}) as detached lots caught up.</figcaption></figure>`;

  // 7b. Placebos
  const pNames = {
    yearearly: "A by-law imagined two years early (2019 Q2–2021 Q1 vs 2021 Q2–2023 Q1)",
    suites: "Laneway and garden suites, which By-law 474-2023 didn't govern",
    houses: "New detached houses, which RD and RS already allowed",
  };
  $("placebo-box").innerHTML = `<p>Three pre-specified placebo tests run the exact same lot-weighted estimator where unlocking multiplexes on <code>RD/RS/RT</code> lots should produce zero slope. A valid baseline sits near 0.00 per 10,000 lots with a large <i>p</i>-value. All three fail:</p>
    <div class="tbl-wrap"><table class="tbl fc-wrap"><thead><tr><th class="txt">Placebo test</th><th>Slope (/10k lots/q)</th><th>Implied homes</th><th>90% range</th><th><i>p</i>-value</th><th class="txt">Result</th></tr></thead><tbody>`
    + D.placebos.map((p) => {
      const res = p.p < 0.1 ? "Fails" : p.p < 0.25 ? "Doubtful" : "Passes";
      return `<tr><th>${pNames[p.key]}</th><td>${signedRate(p.slope_10k)}</td><td>${signed(p.extra)}</td><td>${signed(p.extra_lo)} to ${signed(p.extra_hi)}</td><td>${(p.p * 100).toFixed(1)}%</td><td class="txt"><b>${res}</b></td></tr>`;
    }).join("")
    + `</tbody></table></div>
    <p>Every placebo leans negative for structural reasons unrelated to fourplex zoning: old-city <code>R</code> streets were already adding more infill before 2023 and have the city's laneways for suites, while 2022–24 interest-rate rises depressed custom single-detached house rebuilds on suburban <code>RD</code> lots. That confirms per-lot additive parallel trends do not hold between Toronto's old-city and suburban zones.</p>`;

  // 7c. Eighteen checks
  const CHECK_LABELS = {
    wards: "25 wards instead of 154 neighbourhoods",
    lots: "Direct lot-level split (274k unlocked vs 155k R/RM lots)",
    within_arm: "Comparing neighbourhoods only within the same part of the city",
    all_zones: "All multiplex projects, including outside Chapter 10",
    rd_rs: "Only RD and RS counted as unlocked (RT with R/RM)",
    rd_only: "Only RD (detached) counted as unlocked",
    r_control: "Dropping RM lots (comparing RD/RS/RT against R only)",
    full_small: `Through ${Q[F1]}, homes in 3–4 unit buildings`,
    full_all: `Through ${Q[F1]}, all 3–6 unit multiplex homes`,
    four_wards_full: `Through ${Q[F1]}, inside the 16 four-home wards only`,
    pre4yr: "Four years before (2019 Q2–2023 Q1) instead of two",
    include_q2: "Including 2023 Q2 (the transition quarter) in after",
    filed: "Counting applications since refused or withdrawn",
    issued: "Only permits issued so far",
    new: "New buildings only, not conversions",
    building: "The building's total units, not the units added",
    projects: "Projects, not homes",
    unweighted: "Each neighbourhood weighted equally (200+ Ch. 10 lots)",
  };
  const lwVals = D.leave_ward.map((w) => w.slope_10k);
  const rows = [
    { name: "Pre-specified headline (2023 Q3–2025 Q2)", s: H.slope_10k, lo: H.slope_lo_10k, hi: H.slope_hi_10k, extra: H.extra, main: true },
    { group: "Geography, zoning baseline and weights" },
    ...["wards", "lots", "within_arm", "all_zones", "rd_rs", "rd_only", "r_control", "unweighted"].map((k) => {
      const c = check(k);
      return { name: CHECK_LABELS[k], s: c.slope_10k, extra: c.extra };
    }),
    { name: "Leaving out any one neighbourhood", lo: D.leave_nbhd.min.slope_10k, hi: D.leave_nbhd.max.slope_10k, span: true, spanExtra: `${signed(D.leave_nbhd.min.extra)} to ${signed(D.leave_nbhd.max.extra)}` },
    { name: "Leaving out any one ward", lo: Math.min(...lwVals), hi: Math.max(...lwVals), span: true, spanExtra: `${signed(Math.min(...D.leave_ward.map((w) => w.extra)))} to ${signed(Math.max(...D.leave_ward.map((w) => w.extra)))}` },
    { group: "Time window (catching the later suburban ramp)" },
    ...["full_small", "full_all", "four_wards_full", "pre4yr", "include_q2"].map((k) => {
      const c = check(k);
      return { name: CHECK_LABELS[k], s: c.slope_10k, lo: c.slope_lo_10k, hi: c.slope_hi_10k, extra: c.extra };
    }),
    { group: "How permits and homes are counted" },
    ...["filed", "issued", "new", "building", "projects"].map((k) => {
      const c = check(k);
      return { name: CHECK_LABELS[k], s: c.slope_10k, extra: c.extra, unit: k === "projects" ? " projects" : "" };
    }),
  ];
  const allS = rows.flatMap((r) => [r.s, r.lo, r.hi, 0.5]).filter((v) => v != null);
  const loS = Math.min(-4.5, ...allS) - 0.3, hiS = Math.max(1.0, ...allS) + 0.3;
  const x = (v) => (((v - loS) / (hiS - loS)) * 100).toFixed(2);
  const ticks = [-4, -3, -2, -1, 0, 1].filter((t) => t > loS && t < hiS);

  $("checks-lede").innerHTML = `Each row changes one choice in the pre-specified design and plots the resulting slope (homes per 10,000 unlocked lots a quarter, with implied homes at the right). Notice which two changes pull the estimate almost to zero: dropping <code>RM</code> from the baseline, and extending the post-period through ${Q[F1]} on 3–4 unit buildings.`;
  $("checks").innerHTML = `<ol class="sx-checks">${rows.map((r) => {
    if (r.group) return `<li class="sx-group">${r.group}</li>`;
    const tip = r.span
      ? `${r.name}<br>Slope <b>${signedRate(r.lo)}</b> to <b>${signedRate(r.hi)}</b> /10k lots/q<br>${r.spanExtra} homes`
      : `${r.name}<br>Slope: <b>${signedRate(r.s)}</b> /10k unlocked lots/q<br>Implied difference: <b>${signed(r.extra)}${r.unit ?? " homes"}</b>${r.lo != null ? `<br>90% range: ${signedRate(r.lo)} to ${signedRate(r.hi)}` : ""}`;
    return `<li${r.main ? ' class="main"' : ""}><span class="sx-name">${r.name}</span>
      <span class="sx-track" data-tip="${escapeHTML(tip)}"><span class="sx-one" style="left:${x(0)}%"></span>${r.lo != null ? `<span class="sx-range${r.main ? "" : " span"}" style="left:${x(r.lo)}%;width:${(x(r.hi) - x(r.lo)).toFixed(2)}%"></span>` : ""}${r.s != null ? `<span class="sx-dot" style="left:${x(r.s)}%"></span>` : ""}</span>
      <span class="sx-val">${r.span ? r.spanExtra : `${signed(r.extra)}${r.unit ?? ""}`}</span></li>`;
  }).join("")}
    <li class="sx-axis" aria-hidden="true"><span class="sx-name"></span><span class="sx-track">${ticks.map((t) => `<span style="left:${x(t)}%">${t === 0 ? "0" : signedRate(t)}</span>`).join("")}</span><span class="sx-val"></span></li></ol>`;
  $("checks-note").innerHTML = `Horizontal axis: slope in homes per 10,000 unlocked lots per quarter. Right-hand column: implied homes over that check's post-by-law window.`;

  // 7d. Ward by ward
  const wRows = [...D.wards].sort((a, b) => b.dose - a.dose);
  $("wards-lede").innerHTML = `Toronto's 25 wards ordered from the highest share of Chapter 10 lots newly unlocked to the lowest, with Chapter 10 multiplex homes per quarter before May 2023, in the first two years after, and since mid-2025.`;
  $("wards").innerHTML = `<thead><tr><th class="txt">Ward</th><th>Ch. 10 lots</th><th>Unlocked</th><th>Homes/q, 2021–23</th><th>Homes/q, 2023–25</th><th>Homes/q, ${Q[A1 + 1]}–${Q[F1]}</th><th>Per 10k lots/q, since mid-2025</th></tr></thead><tbody>`
    + wRows.map((w) => {
      const late = w.full - w.post;
      const rLate = late / (w.ch10_lots * nLate) * 10000;
      return `<tr><th>${escapeHTML(w.name)} <span class="small">${+w.ward}</span></th><td>${fmtN(w.ch10_lots)}</td><td>${(w.dose * 100).toFixed(0)}%</td><td>${(w.pre / nPre).toFixed(1)}</td><td>${(w.post / nPost).toFixed(1)}</td><td>${(late / nLate).toFixed(1)}</td><td>${fmt2(rLate)}</td></tr>`;
    }).join("")
    + `</tbody><caption>Chapter 10 low-rise residential parcel addresses and multiplex homes added per quarter in each ward.</caption>`;

  // 7e. Data, definitions and what was decided when
  $("how").innerHTML = `<ul>
    <li><b>Fixed before seeing results.</b> The outcome, the ${studyNbhds.length} study neighbourhoods, the Chapter 10 lot weights, the <code>RD + RS + RT</code> dose definition, the periods (${before} vs ${after}, leaving out <code>${Q[TR]}</code>), the lot-weighted estimator, the ${D.permutations.toLocaleString("en-CA")}-permutation range, the eighteen checks and the three placebos were all fixed on ${day(D.fixed)} after inspecting only the zoning layer and residential lot counts, before any post-by-law permit count by zone or neighbourhood was computed. Nothing in the headline estimate was altered afterwards.</li>
    <li><b>The zoning map.</b> City of Toronto Zoning By-law 569-2013 (<code>Zoning Area - 4326.gpkg</code>, ${fmtN(L.zoning_polygons)} polygons). Note that the published map reflects current post-2023 unit labels (so <code>RM</code> polygons whose old <code>u2</code> or <code>u3</code> caps were raised to <code>u4</code> by ${BYLAW_474} now carry <code>u4</code>), whereas each lot's zone category (<code>RD</code>, <code>RS</code>, <code>RT</code>, <code>RM</code>, <code>R</code>) was unchanged by the by-law. About ${fmtN(L.land_lots_outside_569_2013)} parcel addresses sit in pockets still governed by former municipal by-laws outside 569-2013 and are included in the <code>all_zones</code> check.</li>
    <li><b>Lots.</b> Municipal Address Points with <code>ADDRESS_CLASS_DESC = "Land"</code> (one parcel address per property rather than secondary structure or entrance points), placed in 2021 DAs and the 158 neighbourhoods with <code>pipeline/places.py</code>.</li>
    <li><b>Projects and homes.</b> The <a href="/insights/housing/">Housing page</a>'s list of 3–6 unit houseplex applications (<code>pipeline/multiplex/projects.csv</code>, retrieved ${day(D.retrieved)} through ${MONTHS[+D.last_month.slice(5) - 1]} ${D.last_month.slice(0, 4)}), counted and dated by permit application or revision with the same rules as <a href="/experiments/sixplex/">Sixplex zoning</a>. ${(D.counted.project_zone_match_share * 100).toFixed(1)}% of projects matched an address point and zone.</li>
    <li><b>Refreshed monthly.</b> This page rebuilds alongside the Housing and Sixplex pages whenever new whole months of building permits arrive.</li>
  </ul>
  <p>The code is <a href="https://github.com/vrraiv/sixfigures/blob/main/pipeline/fourplex.py"><code>pipeline/fourplex.py</code></a> (lots and monthly counts) and <a href="https://github.com/vrraiv/sixfigures/blob/main/pipeline/fourplex_insights.py"><code>pipeline/fourplex_insights.py</code></a> (the estimates and catch-up fits), with committed tables in <a href="https://github.com/vrraiv/sixfigures/tree/main/pipeline/fourplex"><code>pipeline/fourplex/</code></a>.</p>`;
}

renderAnswer();
renderWhat();
renderCame();
renderWhy();
renderCatchup();
renderCant();
renderAppendix();
buildToc();
