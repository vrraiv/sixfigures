// The Fourplex zoning experiment: what By-law 474-2023 (May 2023: up to four homes on low-rise
// residential lots across Toronto) did across residential zones, why our comparison failed its
// checks, and what the suburban trajectory shows for the Sixplex experiment, from fourplex.json
// (pipeline/fourplex_insights.py). Every figure in the text is read from that file.
import "./style.css";
import { $, COLORS, escapeHTML, loadFailed, loadJSON } from "./catalogue.js";
import { chart, initPick, initTip, key } from "./charts.js";
import { buildToc, nbMap } from "./nbtools.js";

const D = await loadJSON(`/fourplex.json?v=${__FOURPLEX_VERSION__}`).catch(loadFailed);
const BYLAW_474 = `<a href="https://www.toronto.ca/legdocs/bylaws/2023/law0474.pdf">By-law 474-2023</a>`;
const BYLAW_654 = `<a href="https://www.toronto.ca/legdocs/bylaws/2025/law0654.pdf">By-law 654-2025</a>`;
const LIGHT = COLORS[1], BLUE = COLORS[3], DARK = COLORS[5], ORANGE = "#c2410c";

const Q = D.quarters, [P0, P1] = D.pre, TR = D.transition, [A0, A1] = D.post, [F0, F1] = D.full_post;
const H = D.headline, Z = D.zones, L = D.lots, CU = D.catchup;
const nPre = P1 - P0 + 1, nPost = A1 - A0 + 1, nFull = F1 - F0 + 1, nLate = F1 - A1;

// ---- words and numbers ----------------------------------------------------------------------------------------
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const word = (n) => WORDS[n] ?? String(n);
const fmtN = (v) => (v == null ? "—" : (Math.round(v) + 0).toLocaleString("en-CA"));
const fmt1 = (v) => (v == null ? "—" : v.toFixed(1));
const fmt2 = (v) => (v == null ? "—" : v.toFixed(2));
const signed = (v) => (v == null ? "—" : `${Math.round(v) < 0 ? "−" : Math.round(v) > 0 ? "+" : ""}${Math.abs(Math.round(v)).toLocaleString("en-CA")}`);
const signedRate = (v) => (v == null ? "—" : `${v < -0.005 ? "−" : v > 0.005 ? "+" : ""}${Math.abs(v).toFixed(2)}`);
const fmtP = (p) => (p == null ? "—" : p < 0.001 ? "<0.1%" : `${(p * 100).toFixed(1)}%`);
const about = (v) => fmtN(Math.round(Math.abs(v) / 10) * 10);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const qStart = (q) => `${MONTHS[(+q.at(-1) - 1) * 3]} ${q.slice(0, 4)}`, qEnd = (q) => `${MONTHS[+q.at(-1) * 3 - 1]} ${q.slice(0, 4)}`;
const day = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;
const before = `${qStart(Q[P0])} to ${qEnd(Q[P1])}`, after = `${qStart(Q[A0])} to ${qEnd(Q[A1])}`;
const lateWindow = `${qStart(Q[A1 + 1])} to ${qEnd(Q[F1])}`;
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
const rmLateRate = sumSlice(Z.by_zone_plex.RM, A1 + 1, F1) / (L.rm * nLate) * 10000;
const studyNbhds = D.nbhd.filter((n) => n.dose != null);
const fourWards = D.wards.filter((w) => w.arm === "four");
const failCount = D.placebos.filter((p) => p.p != null && p.p < 0.1).length;
const failWords = failCount === D.placebos.length ? `all ${word(failCount)}` : `${word(failCount)} of ${word(D.placebos.length)}`;

initTip();

// ---- 1. The short answer --------------------------------------------------------------------------------------
function renderAnswer() {
  const unlMult = Math.round(H.unlocked_t1 / Math.max(H.unlocked_t0, 1));
  const rdAhead = rdLateRate >= rLateRate;
  $("answer").innerHTML = `<p class="sx-head">Builders used the new rule on newly unlocked detached-house lots on a large scale, proposing ${fmtN(H.unlocked_t1)} homes in the first two whole years after the by-law, up from ${fmtN(H.unlocked_t0)} in the two years before, and ${fmtN(unlFull)} over the ${word(nFull)} quarters from ${Q[F0]} to ${Q[F1]}. But our baseline comparison failed its own tests and cannot say how many are extra citywide.</p>
    <p>In May 2023 Toronto allowed duplexes, triplexes and fourplexes across every low-rise residential zone (${BYLAW_474}). On the ${fmtN(L.unlocked_lots_in_toronto)} house lots in detached <code>RD</code>, semi-detached <code>RS</code> and townhouse <code>RT</code> zones, where multiplexes had been prohibited, builders went from proposing <b>${fmtN(H.unlocked_t0)} multiplex homes</b> over ${before} (${word(nPre)} quarters) to <b>${fmtN(H.unlocked_t1)} over ${after}</b> (${word(nPost)} quarters, ${unlMult} times as many), and another <b>${fmtN(unlFull - H.unlocked_t1)} over ${lateWindow}</b> (${word(nLate)} quarters).</p>
    <p>Before computing any result, we set up a comparison across Toronto's ${studyNbhds.length} low-rise residential neighbourhoods, using <code>R</code> and <code>RM</code> zones, where multiplexes were already a listed building type, as the stand-in for what would have happened without unlocking detached lots. That comparison gave <b>${signed(H.extra)} homes</b> (90% range ${signed(H.extra_lo)} to ${signed(H.extra_hi)}) and failed ${failWords} placebo tests. Two things broke the baseline. First, <code>R</code> and <code>RM</code> were already adding multiplexes faster than detached zones before 2023, as the early placebo shows. Second, ${BYLAW_474} also loosened unit and floor-space limits inside <code>R</code> and <code>RM</code> right after provincial Bill 23 waived development charges on second and third units, so builders already working in <code>RM</code> and <code>R</code> surged first, from ${fmtN(H.allowed_t0)} to ${fmtN(H.allowed_t1)} homes.</p>
    <p>What the zoning map can show is where the <a href="/experiments/sixplex/">Sixplex zoning</a> page's suburban rise came from: inside the ${word(fourWards.length)} wards left at four homes, most post-2023 multiplex homes sit on newly unlocked detached and semi-detached lots${CU.suburban_ramp.unbounded_hi ? `, with no sign of levelling off in levels through ${Q[F1]}` : ""}, while differences against <code>R</code> and <code>RM</code> do not pin down a half-life.</p>`;

  const card = (name, v, note) => `<div class="card static"><span class="card-name">${name}</span><span class="card-value">${v}</span><span class="card-delta">${note}</span></div>`;
  $("cards").innerHTML = [
    card("Homes on newly unlocked lots", fmtN(H.unlocked_t1), `in the first ${word(nPost)} quarters (${Q[A0]}–${Q[A1]}), up from ${fmtN(H.unlocked_t0)} in the ${word(nPre)} before; ${fmtN(unlFull)} to ${Q[F1]}`),
    card("Baseline comparison (failed tests)", signed(H.extra), `range ${signed(H.extra_lo)} to ${signed(H.extra_hi)}: R & RM surged too, and ${failWords} placebos fail`),
    card("Detached RD vs R vs RM", `${fmt1(rdLateRate)} · ${fmt1(rLateRate)} · ${fmt1(rmLateRate)}`, `homes per 10,000 lots a quarter over ${lateWindow}${rdAhead ? " (RD ahead of R, behind RM)" : ""}`),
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
    + `<figcaption>Dwelling units added on building permits for 3–6 unit multiplexes inside Chapter 10 residential zones: ${fmtN(ch10Full)} homes from ${Q[F0]} to ${Q[F1]}, leaving out the split quarter ${Q[TR]}. Another ${fmtN(sumSlice(Z.other_plex, F0, F1))} were on mixed-use avenues or outside By-law 569-2013.</figcaption>`;
}

// ---- 2. What changed: map of the 158 neighbourhoods by share unlocked -----------------------------------------
let picked = null;
function renderWhat() {
  const unlPct = Math.round((L.unlocked_lots_in_toronto / L.ch10_lots_in_toronto) * 100);
  const noCh10 = D.nbhd.length - studyNbhds.length;
  $("what-lede").innerHTML = `<p>Before May 2023, Chapter 10 of Toronto's Zoning By-law 569-2013 split low-rise residential streets into five zones. Three of them, <b><code>RD</code></b> (detached, ${fmtN(L.rd)} parcel addresses), <b><code>RS</code></b> (semi-detached, ${fmtN(L.rs)}) and <b><code>RT</code></b> (townhouse, ${fmtN(L.rt)}), prohibited duplexes, triplexes and fourplexes. Together they hold <b>${fmtN(L.unlocked_lots_in_toronto)} lots (${unlPct}% of Chapter 10)</b>, mostly in Etobicoke, North York, Scarborough and East York, plus enclaves such as Rosedale and Lawrence Park.</p>
    <p>The other two, <b><code>R</code></b> (${fmtN(L.r)} lots, mostly in the old city of Toronto) and <b><code>RM</code></b> (${fmtN(L.rm)} lots, concentrated in York, southern Etobicoke and parts of North York), already listed duplexes, triplexes and fourplexes. Our test asked whether neighbourhoods where the by-law unlocked a larger share of lots gained more multiplex homes per lot than neighbourhoods where multiplexes were already listed.</p>`;

  const EDGES = [0.1, 0.4, 0.7, 0.9, 0.98];
  const fill = (i) => {
    const d = D.nbhd[i].dose;
    if (d == null) return null;
    return COLORS[EDGES.filter((e) => d >= e).length];
  };
  const tip = (i) => {
    const n = D.nbhd[i], nm = escapeHTML(n.name);
    if (n.dose == null) return `<b>${nm}</b><br>No Chapter 10 low-rise residential lots (high-rise or mixed-use zoning)`;
    return `<b>${nm}</b><br>Newly unlocked lots (RD, RS, RT): <b>${(n.dose * 100).toFixed(0)}%</b> (${fmtN(n.unlocked_lots)} of ${fmtN(n.ch10_lots)} Chapter 10 lots)<br>Multiplex homes a quarter: <b>${(n.pre / nPre).toFixed(1)}</b> before, <b>${(n.post / nPost).toFixed(1)}</b> in ${Q[A0]}–${Q[A1]}, <b>${((n.full - n.post) / nLate).toFixed(1)}</b> in ${Q[A1 + 1]}–${Q[F1]}`;
  };
  const fig = $("nb-map"), bar = $("nb-bar");
  fig.innerHTML = nbMap(D.nbhd, D.map, fill, tip, "Toronto's 158 neighbourhoods shaded by the share of low-rise residential lots newly unlocked for multiplexes in May 2023");
  initPick(fig, bar, () => picked, (i) => { picked = i; }, () => "", D.nbhd.map((n) => n.name));

  const labels = ["Under 10%", "10–40%", "40–70%", "70–90%", "90–98%", "98–100%"];
  $("map-key").innerHTML = labels.map((l, k) => `<li><span class="key-sq" style="background:${COLORS[k]}"></span>${l} unlocked</li>`).join("")
    + `<li><span class="key-sq" style="background:repeating-linear-gradient(45deg,#f0f0ec 0 3px,#c9c9c3 3px 5px)"></span>No Chapter 10 lots (${word(noCh10)})</li>`;
  $("map-note").innerHTML = `Share of each neighbourhood's Chapter 10 parcel addresses (${fmtN(L.ch10_lots_in_toronto)} citywide) zoned RD, RS or RT. Select a neighbourhood to inspect its figures.`;
}

// ---- 3. Builders moved onto detached lots, while RM and R jumped first ----------------------------------------
function renderCame() {
  const rmPre = sumSlice(Z.by_zone_plex.RM, P0, P1), rmPost = sumSlice(Z.by_zone_plex.RM, A0, A1);
  const rPre = sumSlice(Z.by_zone_plex.R, P0, P1), rPost = sumSlice(Z.by_zone_plex.R, A0, A1);
  const rdPre = sumSlice(Z.by_zone_plex.RD, P0, P1), rdPost = sumSlice(Z.by_zone_plex.RD, A0, A1), rdLate = sumSlice(Z.by_zone_plex.RD, A1 + 1, F1);
  const firstMult = Math.round(Z.by_zone_plex.RD[A0] / Math.max(Z.by_zone_plex.RD[TR], 1));
  const rmMult = (rmPost / Math.max(rmPre, 1)).toFixed(1), rMult = (rPost / Math.max(rPre, 1)).toFixed(1);

  $("came-lede").innerHTML = `<p>Putting each zone on the same footing, that is, homes proposed per 10,000 lots each quarter, shows both halves of what happened after May 2023.</p>
    <p>Before the by-law, detached-house zones (<code>RD</code>) saw almost nothing: ${fmtN(rdPre)} multiplex homes across ${fmtN(L.rd)} lots in ${word(nPre)} quarters (${fmt2(rdPre / (L.rd * nPre) * 10000)} per 10,000 lots a quarter), each needing a variance. In ${Q[A0]}, the first whole quarter after the by-law, <code>RD</code> jumped ${word(firstMult)}-fold from ${Q[TR]} and kept climbing: ${fmtN(rdPost)} homes over ${after}, and ${fmtN(rdLate)} over ${lateWindow}. Over that period the rate was ${fmt2(rdLateRate)} per 10,000 lots a quarter, ${rdLateRate >= rLateRate ? "ahead of" : "near"} old-city <code>R</code> lots at ${fmt2(rLateRate)}.</p>
    <p>At the same time, <b><code>RM</code> and <code>R</code> jumped too</b>. Over ${after}, <code>RM</code> grew ×${rmMult} (${fmtN(rmPre)} to ${fmtN(rmPost)} homes, and ${fmt2(rmLateRate)} per 10,000 lots a quarter since) and <code>R</code> grew ×${rMult} (${fmtN(rPre)} to ${fmtN(rPost)}). Even where multiplexes were already listed, ${BYLAW_474} raised two- and three-unit limits in <code>RM</code> to four, exempted multiplexes from floor-space limits, and permitted multiple front doors, months after Ontario's Bill 23 waived municipal development charges on second and third units. Builders already active in <code>RM</code> and <code>R</code> streets moved first.</p>`;

  $("came-fig").innerHTML = `<h3 class="sub-h">Homes proposed per 10,000 lots in each zone, every three months</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: "RD (detached zones, newly unlocked)", color: BLUE, values: cut(Z.by_zone_10k.RD) },
        { name: "RM (multi-unit zones: unit & floor-space limits lifted)", color: ORANGE, values: cut(Z.by_zone_10k.RM) },
        { name: "R (old-city residential: floor-space & door rules lifted)", color: DARK, dash: true, values: cut(Z.by_zone_10k.R) },
      ],
      fmt: fmt2,
      marks,
      height: 220,
    })
    + key([
      [`RD: detached-house zones (${fmtN(L.rd)} lots, newly unlocked)`, BLUE, "line"],
      [`RM: multi-unit residential (${fmtN(L.rm)} lots)`, ORANGE, "line"],
      [`R: old-city residential (${fmtN(L.r)} lots; six homes in 8 wards from June 2025)`, DARK, "line"],
    ])
    + `<figcaption>Quarterly multiplex homes added per 10,000 parcel addresses in the three largest Chapter 10 zones (RS and RT are in the table below).</figcaption>`;

  const zRows = [
    ["RD", "Detached-house", "Detached house only (unlocked)", L.rd],
    ["RS", "Semi-detached", "Detached or semi only (unlocked)", L.rs],
    ["RT", "Townhouse", "Townhouses, detached, semi (unlocked)", L.rt],
    ["RM", "Residential Multiple", "Multiplexes listed; unit & floor-space limits lifted", L.rm],
    ["R", "Residential (old city)", "Multiplexes listed; floor-space limits lifted; 6 homes in 2025", L.r],
  ];
  $("zone-tbl").innerHTML = `<thead><tr><th class="txt">Zone</th><th class="txt">Rule before May 2023</th><th>Lots</th><th>Homes, ${Q[P0]}–${Q[P1]}</th><th>Homes, ${Q[A0]}–${Q[A1]}</th><th>Homes, ${Q[A1 + 1]}–${Q[F1]}</th><th>Per 10k lots/q, before → ${Q[A0].slice(0, 4)}–${Q[A1].slice(2, 4)} → since</th></tr></thead><tbody>`
    + zRows.map(([z, label, rule, lots]) => {
      const s = Z.by_zone_plex[z];
      const a = sumSlice(s, P0, P1), b = sumSlice(s, A0, A1), c = sumSlice(s, A1 + 1, F1);
      const r0 = a / (lots * nPre) * 10000, r1 = b / (lots * nPost) * 10000, r2 = c / (lots * nLate) * 10000;
      return `<tr><th><code>${z}</code> · ${label}</th><td class="txt">${rule}</td><td>${fmtN(lots)}</td><td>${fmtN(a)}</td><td>${fmtN(b)}</td><td>${fmtN(c)}</td><td>${fmt2(r0)} → ${fmt2(r1)} → <b>${fmt2(r2)}</b></td></tr>`;
    }).join("")
    + `</tbody><caption>Parcel addresses (<code>Land</code>) and multiplex homes added in each Chapter 10 zone across ${before} (${nPre} quarters), ${after} (${nPost} quarters), and ${lateWindow} (${nLate} quarters).</caption>`;
}

// ---- 4. Why our comparison failed its own tests ---------------------------------------------------------------
function renderWhy() {
  const [gHigh, gMid, gLow] = D.groups;
  const rCtrl = check("r_control"), fourFull = check("four_wards_full"), fullAll = check("full_all"), fullSm = check("full_small");
  const earlyP = placebo("yearearly"), suitesP = placebo("suites"), housesP = placebo("houses");
  const shrinkPct = Math.round((1 - Math.abs(rCtrl.extra / H.extra)) * 100);
  const earlyShare = Math.round(Math.abs(earlyP.slope_10k / H.slope_10k) * 100);
  const smallR25Q2 = Z.allowed_small[A1], smallRLate = Z.allowed_small[F1];
  const bigR25Q2 = Z.allowed_big[A1], bigRLate = Z.allowed_big[F1];

  $("why-lede").innerHTML = `<p>Our main test compared ${after}, stopping before June 2025's sixplex rule, with ${before}. Across the ${studyNbhds.length} neighbourhoods weighted by their Chapter 10 lots, neighbourhoods with 100% newly unlocked lots gained <b>${Math.abs(H.slope_10k).toFixed(2)} ${H.slope_10k <= 0 ? "fewer" : "more"} homes per 10,000 lots a quarter</b> than neighbourhoods with 0% unlocked lots, in which proposals rose ${signedRate(H.base_10k)}. Across all unlocked lots, that comes to <b>${signed(H.extra)} homes</b>.</p>
    <p>Taken literally, ${signed(H.extra)} would mean legalizing fourplexes on detached lots prevented about ${about(H.extra)} homes there, while proposals on those lots rose from ${fmtN(H.unlocked_t0)} to ${fmtN(H.unlocked_t1)}. What failed is the assumption that <code>R</code> and <code>RM</code> show what detached neighbourhoods would have done without the by-law:</p>
    <ul>
      <li><b><code>R</code> and <code>RM</code> were already rising faster before the by-law.</b> Imagining the by-law two years early, by comparing ${Q[D.pre4[0]]}–2021 Q1 against ${Q[P0]}–${Q[P1]} before either ${BYLAW_474} or Bill 23, gives a slope of <b>${signedRate(earlyP.slope_10k)}</b> per 10,000 lots (${signed(earlyP.extra)} homes, <i>p</i> = ${fmtP(earlyP.p)}), already about ${earlyShare}% of the headline slope. The other two placebos lean the same way. Laneway and garden suites give <b>${signed(suitesP.extra)}</b> (<i>p</i> = ${fmtP(suitesP.p)}), as laneways sit in old-city <code>R</code> areas. New detached houses give <b>${signed(housesP.extra)}</b> (<i>p</i> = ${fmtP(housesP.p)}), partly from higher interest rates slowing suburban house rebuilds and partly where multiplexes replaced them.</li>
      <li><b><code>RM</code> surged hardest of any zone, and keeps driving the gap across suburban neighbourhoods.</b> Leaving <code>RM</code> lots and permits out of each neighbourhood shrinks the ${Q[A0]}–${Q[A1]} gap by ${shrinkPct}%, from ${signed(H.extra)} to <b>${signed(rCtrl.extra)} homes</b> (<i>p</i> = ${fmtP(rCtrl.p)}). Conversely, looking across all ${word(nFull)} quarters (${Q[F0]}–${Q[F1]}) in the neighbourhoods mostly in the ${word(fourWards.length)} four-home wards, where <code>RM</code> makes up most of the already-listed stock, gives <b>${signed(fourFull.extra)} homes</b> (${signedRate(fourFull.slope_10k)} per 10,000 lots a quarter). <code>R</code> and <code>RM</code> lots in those wards proposed ${fmt2(CU.by_year.at(-1).four_wards_allowed_10k)} homes per 10,000 lots a quarter over ${lateWindow}, against ${fmt2(CU.by_year.at(-1).four_wards_unlocked_10k)} on unlocked lots.</li>
      <li><b>Counting 3–4 unit buildings alone after June 2025 overstates catch-up.</b> Through ${Q[F1]}, all 3–6 unit multiplexes citywide give ${signed(fullAll.extra)} homes (${signedRate(fullAll.slope_10k)} per 10,000 lots, <i>p</i> = ${fmtP(fullAll.p)}). Restricting to 3–4 unit buildings narrows that to ${signed(fullSm.extra)} (<i>p</i> = ${fmtP(fullSm.p)}), partly because builders on <code>R</code> and <code>RM</code> lots shifted from 3–4 unit buildings (${fmtN(smallR25Q2)} homes in ${Q[A1]} to ${fmtN(smallRLate)} in ${Q[F1]}) into 5–6 unit buildings (${fmtN(bigR25Q2)} to ${fmtN(bigRLate)}) once sixplexes were allowed downtown.</li>
    </ul>`;

  $("groups-fig").innerHTML = `<h3 class="sub-h">Neighbourhoods grouped by zoning: multiplex homes per 10,000 lots, by quarter</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: gHigh.name, color: BLUE, values: cut(gHigh.rate_10k_q) },
        { name: gMid.name, color: ORANGE, values: cut(gMid.rate_10k_q) },
        { name: gLow.name, color: DARK, dash: true, values: cut(gLow.rate_10k_q) },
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
    + `<figcaption>All 3–6 unit multiplex homes proposed per 10,000 Chapter 10 lots. Mixed neighbourhoods, which hold much of the city's RM stock, and old-city R neighbourhoods jumped first. Mostly detached neighbourhoods started near zero and climbed through ${Q[F1]}.</figcaption>`;

  $("why-after").innerHTML = `<p>Because pre-by-law trends already differed between zones and ${BYLAW_474} and Bill 23 touched every zone at once, comparing Toronto's own zones cannot isolate how many of the ${fmtN(ch10Full)} Chapter 10 multiplex homes proposed from ${Q[F0]} to ${Q[F1]} are net additions. Answering that citywide question would require comparable permit records from cities whose zoning did not change.</p>`;
}

// ---- 5. What this shows for the Sixplex experiment: the suburban catch-up -------------------------------------
function renderCatchup() {
  const unl16Pre = sumSlice(Z.four_wards_unlocked_plex, P0, P1);
  const unl16Full = sumSlice(Z.four_wards_unlocked_plex, F0, F1);
  const all16Full = sumSlice(Z.four_wards_allowed_plex, F0, F1);
  const tot16Full = unl16Full + all16Full;
  const unlShare16 = Math.round((unl16Full / tot16Full) * 100);
  const ramp = CU.suburban_ramp;
  const yr = CU.by_year;

  const q2024 = Q.indexOf("2024 Q1") < 0 ? A0 : Q.indexOf("2024 Q1");
  const rrmFrom24 = Z.four_wards_allowed_plex.slice(q2024, F1 + 1);
  const rrmMin = Math.min(...rrmFrom24), rrmMax = Math.max(...rrmFrom24);

  const padPre = Array(F0 - from).fill(null);
  const fitBestHomes = [...padPre, ...ramp.fitted_best.map((r) => +(r * L.four_wards_unlocked / 10000).toFixed(1))];
  const fitH4Homes = [...padPre, ...ramp.fitted_h4.map((r) => +(r * L.four_wards_unlocked / 10000).toFixed(1))];
  const bestLineName = ramp.flat_fits_better ? "Flat step on unlocked lots" : ramp.linear_fits_better ? "Straight-line fit on unlocked lots (no curvature yet)" : `Best saturation fit (${ramp.best_half_life} quarters)`;
  const levelSummary = ramp.unbounded_hi ? "proposals show no levelling off yet in levels" : `unlocked-lot levels fit a half-life around ${ramp.best_half_life ?? ramp.half_life_lo} quarters`;
  const slopeOpen = CU.four_wards_slope.unbounded_lo && CU.four_wards_slope.unbounded_hi;

  $("catchup-lede").innerHTML = `<p>We chose this experiment first because the <a href="/experiments/sixplex/">Sixplex zoning</a> page rests on an assumption about the suburbs. Before Toronto allowed sixplexes in eight downtown wards in June 2025 (${BYLAW_654}), the sixteen four-home wards were already gaining on the eight. The Sixplex headline assumes that relative drift halves its pace every four quarters from June 2025.</p>
    <p>Looking inside <b>those ${word(fourWards.length)} four-home wards</b>, where sixplex zoning never applied, separates what the data show clearly from what remains uncertain:</p>
    <ol class="sx-steps">
      <li><b>Most of the sixteen wards' multiplex homes sit on newly unlocked lots.</b> Of the ${fmtN(tot16Full)} Chapter 10 multiplex homes proposed in the ${word(fourWards.length)} wards from ${Q[F0]} to ${Q[F1]}, <b>${fmtN(unl16Full)} (${unlShare16}%)</b> are on <code>RD</code>, <code>RS</code> and <code>RT</code> lots that prohibited multiplexes before May 2023, up from ${fmtN(unl16Pre)} over ${before}.</li>
      <li><b>On unlocked lots, ${levelSummary}; in differences against <code>R</code> and <code>RM</code>, ${slopeOpen ? "a half-life is not pinned down" : "the range stays wide"}.</b> On unlocked lots in the ${word(fourWards.length)} wards, proposals averaged <b>${fmt1(yr[0].four_wards_unlocked_q)}</b> homes a quarter before the by-law, <b>${fmt1(yr[1].four_wards_unlocked_q)}</b> in Year 1, <b>${fmt1(yr[2].four_wards_unlocked_q)}</b> in Year 2, and <b>${fmt1(yr.at(-1).four_wards_unlocked_q)}</b> over ${lateWindow}, while <code>R</code> and <code>RM</code> lots in those wards ran between ${fmtN(rrmMin)} and ${fmtN(rrmMax)} homes a quarter from 2024 Q1 on.</li>
    </ol>`;

  $("catchup-fig").innerHTML = `<h3 class="sub-h">Inside the ${word(fourWards.length)} four-home wards: homes proposed by quarter</h3>`
    + chart({
      labels: cut(Q),
      bars: [
        { name: `Newly unlocked lots (RD, RS, RT) in the ${fourWards.length} wards`, color: BLUE, values: cut(Z.four_wards_unlocked_plex) },
        { name: `R & RM lots in the ${fourWards.length} wards`, color: LIGHT, values: cut(Z.four_wards_allowed_plex) },
      ],
      lines: [
        { name: bestLineName, color: DARK, values: fitBestHomes },
        { name: "Four-quarter half-life from May 2023 on unlocked lots", color: ORANGE, dash: true, values: fitH4Homes },
      ],
      fmt: fmtN,
      marks: [{ at: TR - from + 0.5, label: "Four-home rule" }],
      height: 220,
    })
    + key([
      [`Newly unlocked lots (RD, RS, RT: ${fmtN(L.four_wards_unlocked)} lots)`, BLUE],
      [`R & RM lots (${fmtN(L.four_wards_allowed)} lots)`, LIGHT],
      [bestLineName, DARK, "line"],
      ["Four-quarter half-life curve from May 2023 on unlocked lots", ORANGE, "line"],
    ])
    + `<figcaption>Chapter 10 multiplex homes proposed in the ${word(fourWards.length)} wards left at four units. Curves are fitted by least squares from ${Q[F0]} to ${Q[F1]}. The last two quarters, with ${fmtN(Z.four_wards_unlocked_plex[F1 - 1])} and ${fmtN(Z.four_wards_unlocked_plex[F1])} unlocked-lot homes, carry much of the level fit.</figcaption>`;

  const fitRow = (label, cf) => {
    const range = cf.unbounded_lo && cf.unbounded_hi ? "Not pinned down"
      : cf.unbounded_lo ? `Up to ${cf.half_life_hi} quarters`
      : cf.unbounded_hi ? `${cf.half_life_lo} quarters or longer`
      : `${cf.half_life_lo} to ${cf.half_life_hi} quarters`;
    const best = cf.flat_fits_better ? "Instant step"
      : cf.linear_fits_better ? "Straight line (no curvature)"
      : `${cf.best_half_life} quarters`;
    return `<tr><th>${label}</th><td>${best}</td><td>${range}</td><td class="txt">${cf.h4_in_range ? "Inside range" : "Fits worse"}</td><td class="txt">${cf.flat_in_range ? "Inside range" : "Fits worse"}</td></tr>`;
  };
  const bothSlopesAccept = CU.four_wards_slope.h4_in_range && CU.four_wards_slope.flat_in_range && CU.plex_slope.h4_in_range && CU.plex_slope.flat_in_range;

  $("catchup-after").innerHTML = `<p>Sixplex models the log ratio of the eight downtown wards to the sixteen from ${Q[A1]} onward, whereas the curves here fit levels or per-lot neighbourhood slopes from ${Q[F0]}. Across all three series tested from ${Q[F0]} to ${Q[F1]}, the results differ by whether <code>R</code> and <code>RM</code> are subtracted:</p>
    <div class="tbl-wrap"><table class="tbl fc-wrap"><thead><tr><th class="txt">Series (${Q[F0]}–${Q[F1]})</th><th>Best fit</th><th>90% F-contour</th><th class="txt">4-quarter half-life</th><th class="txt">Instant step</th></tr></thead><tbody>
      ${fitRow(`Unlocked-lot rate in the ${fourWards.length} four-home wards`, CU.suburban_ramp)}
      ${fitRow(`Neighbourhood slope (neighbourhoods mostly in the ${fourWards.length} wards)`, CU.four_wards_slope)}
      ${fitRow("Citywide neighbourhood slope (all 3–6 unit homes)", CU.plex_slope)}
    </tbody></table></div>
    <p>${ramp.h4_in_range ? "Even on unlocked suburban levels, a four-quarter half-life sits within the 90% contour" : "On unlocked suburban levels, a four-quarter half-life from May 2023 fits worse than a continuing climb (driven largely by the last two quarters)"}; ${bothSlopesAccept ? "on both neighbourhood-slope series against R and RM, both a four-quarter half-life and an instant step sit inside the range" : "the neighbourhood-slope series remain wide"}. Sixplex's post-June-2025 half-life therefore remains an assumption rather than a settled number.</p>`;
}

// ---- 6. What this can't tell you ------------------------------------------------------------------------------
function renderCant() {
  $("cant").innerHTML = [
    `<b>How many total homes Toronto gained from the by-law.</b> Pre-by-law trends already differed across zones. ${BYLAW_474} and provincial Bill 23 also changed rules and fees in <code>R</code> and <code>RM</code> at the same time as in <code>RD</code>, <code>RS</code> and <code>RT</code>, which left no untouched residential zone in the city.`,
    `<b>Whether the homes get built.</b> Building permits record applications and issued permits, not finished homes.`,
    `<b>How many replaced single-detached rebuilds.</b> A fourplex built on an <code>RD</code> lot where a custom house would otherwise have replaced a bungalow adds three net homes, not four.`,
    `<b>Projects outside the 3–6 unit multiplex list.</b> Secondary suites inside a house and standalone laneway or garden suites are separate categories on permits.`,
    `<b>Anything about rents, prices or who lives in them.</b> Permit records carry unit counts and descriptions, not tenure or asking rents.`,
  ].map((t) => `<li>${t}</li>`).join("");
}

// ---- 7. Technical appendix ------------------------------------------------------------------------------------
function renderAppendix() {
  const wardsChk = check("wards");
  $("est").innerHTML = `<p>Every neighbourhood <i>i</i> of the ${studyNbhds.length} with Chapter 10 residential parcel addresses has a lot count <i>L<sub>i</sub></i> (totalling ${fmtN(L.ch10_lots_in_toronto)}, fixed as of ${day(D.lots_fixed)}) and an unlocked share <i>d<sub>i</sub></i> in <code>RD</code>, <code>RS</code> or <code>RT</code> (${fmtN(L.unlocked_lots_in_toronto)} unlocked lots in all). Ratios divide by zero where detached-only neighbourhoods had no multiplexes before May 2023, so the estimator works in quarterly homes per lot:</p>
    <ol class="sx-steps">
      <li><b>Rate change.</b> For each neighbourhood, <i>&Delta;y<sub>i</sub></i> is homes proposed per Chapter 10 lot per quarter in ${after} (${nPost} quarters) minus the same in ${before} (${nPre} quarters), leaving out ${Q[TR]}, since the by-law took effect on ${day(D.bylaw.four)}, mid-quarter.</li>
      <li><b>Lot-weighted line.</b> Fitting <i>&Delta;y<sub>i</sub> = &alpha; + &beta; d<sub>i</sub></i> with weights <i>L<sub>i</sub></i> gives <i>&alpha;</i> = <b>${signedRate(H.base_10k)}</b> homes per 10,000 lots a quarter at <i>d</i> = 0, and <i>&beta;</i> = <b>${signedRate(H.slope_10k)}</b> at <i>d</i> = 1.</li>
      <li><b>Decomposition.</b> By the weighted normal equations, total Chapter 10 homes after (${fmtN(H.t1)}) equal <code>expected</code> = <i>T<sub>0</sub>(Q<sub>1</sub>/Q<sub>0</sub>) + &alpha;LQ<sub>1</sub></i> (${fmtN(H.expected)}, had every lot moved like <i>d</i> = 0) plus <code>extra</code> = <i>&beta;UQ<sub>1</sub></i> = <b>${signed(H.extra)}</b> homes.</li>
      <li><b>Permutation range.</b> Shuffling <i>d</i> across the ${studyNbhds.length} neighbourhoods ${D.permutations.toLocaleString("en-CA")} times gives Monte Carlo <i>p</i> = ${fmtP(H.p)} and a ${Math.round(D.level * 100)}% range of <b>${signed(H.extra_lo)} to ${signed(H.extra_hi)}</b> homes (${signedRate(H.slope_lo_10k)} to ${signedRate(H.slope_hi_10k)} per 10,000 unlocked lots a quarter). Because zoning is spatially clustered across neighbouring areas, shuffling neighbourhoods overstates precision: running the same test across the 25 wards gives <i>p</i> = ${fmtP(wardsChk.p)}.</li>
    </ol>
    <figure class="panel"><h3 class="sub-h">Quarter-by-quarter neighbourhood slope (homes per 10,000 lots at 100% unlocked minus 0% unlocked)</h3>`
    + chart({
      labels: cut(Q),
      lines: [
        { name: `All ${studyNbhds.length} residential neighbourhoods`, color: BLUE, values: cut(D.by_quarter.slope_plex_10k) },
        { name: `Neighbourhoods mostly in the ${fourWards.length} four-home wards`, color: ORANGE, dash: true, values: cut(D.by_quarter.slope_four_wards_10k) },
      ],
      fmt: signedRate,
      marks,
      height: 190,
    })
    + key([
      [`All ${studyNbhds.length} neighbourhoods (all 3–6 unit multiplexes)`, BLUE, "line"],
      [`Neighbourhoods mostly in the ${fourWards.length} four-home wards (no sixplex rule)`, ORANGE, "line"],
    ])
    + `<figcaption>A negative value means 0%-unlocked (R/RM) neighbourhoods proposed more homes per 10,000 lots that quarter than 100%-unlocked (RD/RS/RT) neighbourhoods. Both series dip sharply in 2024 when RM and R surged first${D.by_quarter.slope_four_wards_10k.slice(A1 + 1, F1 + 1).every((v) => v < 0) ? `. In the four-home wards' neighbourhoods the slope stays below zero through ${Q[F1]} as RM outpaces RD per parcel` : ""}.</figcaption></figure>`;

  const pNames = {
    yearearly: `A by-law imagined two years early (${Q[D.pre4[0]]}–2021 Q1 vs ${Q[P0]}–${Q[P1]})`,
    suites: "Laneway and garden suites, which By-law 474-2023 did not govern",
    houses: "New detached houses (partly affected if multiplexes replace house rebuilds)",
  };
  $("placebo-box").innerHTML = `<p>Three placebo tests run the same lot-weighted estimator on series or periods where unlocking multiplexes on <code>RD/RS/RT</code> lots was not the change. Following the <a href="/experiments/sixplex/">Sixplex</a> page's thresholds (fails under 10%, doubtful under 25%), ${failWords} fail:</p>
    <div class="tbl-wrap"><table class="tbl fc-wrap"><thead><tr><th class="txt">Placebo test</th><th>Slope (/10k lots/q)</th><th>Implied homes</th><th>90% range</th><th><i>p</i>-value</th><th class="txt">Result</th></tr></thead><tbody>`
    + D.placebos.map((p) => {
      const res = p.p < 0.1 ? "Fails" : p.p < 0.25 ? "Doubtful" : "Passes";
      return `<tr><th>${pNames[p.key]}</th><td>${signedRate(p.slope_10k)}</td><td>${signed(p.extra)}</td><td>${signed(p.extra_lo)} to ${signed(p.extra_hi)}</td><td>${fmtP(p.p)}</td><td class="txt"><b>${res}</b></td></tr>`;
    }).join("")
    + `</tbody></table></div>
    <p>The early placebo is the cleanest diagnostic: before either ${BYLAW_474} or Bill 23, <code>R</code> and <code>RM</code> neighbourhoods were already accelerating against <code>RD</code> by ${Math.abs(placebo("yearearly").slope_10k).toFixed(2)} homes per 10,000 lots a quarter. Laneway suites concentrate where laneways exist, on old-city <code>R</code> streets. New detached houses, of which ${(D.counted.houses_nbhd_match_share * 100).toFixed(1)}% matched to a neighbourhood against ${(D.counted.suites_nbhd_match_share * 100).toFixed(1)}% for suites, reflect both interest-rate sensitivity on suburban <code>RD</code> rebuilds and any direct replacement of single-house rebuilds by multiplexes.</p>`;

  const unlK = Math.round(L.unlocked_lots_in_toronto / 1000), allK = Math.round(L.allowed_in_toronto / 1000);
  const CHECK_LABELS = {
    wards: `25 wards instead of ${studyNbhds.length} neighbourhoods`,
    lots: `Direct lot-level split (${unlK}k unlocked vs ${allK}k R/RM lots)`,
    within_arm: "Comparing neighbourhoods only within the same part of the city",
    all_zones: "All multiplex projects, including outside Chapter 10",
    rd_rs: "Only RD and RS counted as unlocked (RT with R/RM)",
    rd_only: "Only RD (detached) counted as unlocked",
    r_control: "Dropping RM lots and RM permits in each neighbourhood",
    lots_r_control: "Direct lot-level split of RD/RS/RT against R only (no RM)",
    four_wards_full: `Through ${Q[F1]}, neighbourhoods mostly in the ${fourWards.length} four-home wards`,
    full_all: `Through ${Q[F1]}, all 3–6 unit multiplex homes citywide`,
    full_small: `Through ${Q[F1]}, 3–4 unit buildings (includes 4-to-6-unit shift)`,
    pre4yr: `Four years before (${Q[D.pre4[0]]}–${Q[P1]}) instead of two`,
    include_q2: `Including ${Q[TR]} (the transition quarter) in after`,
    filed: "Counting applications since refused or withdrawn",
    issued: "Only permits issued so far",
    new: "New buildings only, not conversions",
    building: "The building's total units, not the units added",
    projects: "Projects, not homes",
    unweighted: `Each neighbourhood weighted equally (${D.nbhd.filter((n) => n.ch10_lots >= 200).length} with 200+ lots)`,
  };
  const lwSlopes = D.leave_ward.map((w) => w.slope_10k), lwExtras = D.leave_ward.map((w) => w.extra);
  const rows = [
    { name: `Headline (${Q[A0]}–${Q[A1]})`, s: H.slope_10k, lo: H.slope_lo_10k, hi: H.slope_hi_10k, extra: H.extra, main: true },
    { group: "Geography, zoning baseline and weights" },
    ...["wards", "lots", "within_arm", "all_zones", "rd_rs", "rd_only", "r_control", "lots_r_control", "unweighted"].map((k) => {
      const c = check(k);
      return { name: CHECK_LABELS[k], s: c.slope_10k, lo: c.slope_lo_10k, hi: c.slope_hi_10k, extra: c.extra };
    }),
    { name: "Leaving out any one neighbourhood", lo: D.leave_nbhd.min.slope_10k, hi: D.leave_nbhd.max.slope_10k, span: true, spanExtra: `${signed(D.leave_nbhd.min.extra)} to ${signed(D.leave_nbhd.max.extra)}` },
    { name: "Leaving out neighbourhoods mostly in any one ward", lo: Math.min(...lwSlopes), hi: Math.max(...lwSlopes), span: true, spanExtra: `${signed(Math.min(...lwExtras))} to ${signed(Math.max(...lwExtras))}` },
    { group: "Time window" },
    ...["four_wards_full", "full_all", "full_small", "pre4yr", "include_q2"].map((k) => {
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
  const ticks = [-5, -4, -3, -2, -1, 0, 1].filter((t) => t > loS && t < hiS);

  $("checks-lede").innerHTML = `Each row changes one choice in the design and plots the slope in homes per 10,000 unlocked lots a quarter. The implied homes over that check's post-period are at the right.`;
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
  $("checks-note").innerHTML = `Horizontal axis: slope in homes per 10,000 unlocked lots per quarter. Grey bars show 90% permutation ranges on key checks and the leave-one-out spans.`;

  const wRows = [...D.wards].sort((a, b) => (b.dose ?? 0) - (a.dose ?? 0));
  $("wards-lede").innerHTML = `Toronto's 25 wards ordered from the highest share of Chapter 10 lots newly unlocked to the lowest, with Chapter 10 multiplex homes per quarter before May 2023, in ${Q[A0]}–${Q[A1]}, and in ${Q[A1 + 1]}–${Q[F1]}.`;
  $("wards").innerHTML = `<thead><tr><th class="txt">Ward</th><th>Ch. 10 lots</th><th>Unlocked</th><th>Homes/q, ${Q[P0]}–${Q[P1]}</th><th>Homes/q, ${Q[A0]}–${Q[A1]}</th><th>Homes/q, ${Q[A1 + 1]}–${Q[F1]}</th><th>Per 10k lots/q, ${Q[A1 + 1]}–${Q[F1]}</th></tr></thead><tbody>`
    + wRows.map((w) => {
      const late = w.full - w.post;
      const rLate = w.ch10_lots > 0 ? late / (w.ch10_lots * nLate) * 10000 : null;
      return `<tr><th>${escapeHTML(w.name)} <span class="small">${+w.ward}</span></th><td>${fmtN(w.ch10_lots)}</td><td>${w.dose == null ? "—" : `${(w.dose * 100).toFixed(0)}%`}</td><td>${(w.pre / nPre).toFixed(1)}</td><td>${(w.post / nPost).toFixed(1)}</td><td>${(late / nLate).toFixed(1)}</td><td>${fmt2(rLate)}</td></tr>`;
    }).join("")
    + `</tbody><caption>Chapter 10 low-rise residential parcel addresses and multiplex homes added per quarter in each ward.</caption>`;

  $("how").innerHTML = `<ul>
    <li><b>Fixed in advance, mostly.</b> The outcome, the ${studyNbhds.length} study neighbourhoods and their Chapter 10 lot weights, the <code>RD + RS + RT</code> unlocked share, the periods (${before} against ${after}, leaving out ${Q[TR]}), the lot-weighted estimator, the ${D.permutations.toLocaleString("en-CA")}-permutation range, the core checks and the three placebos were chosen in the working session on ${day(D.fixed)}, after inspecting only the zoning categories and residential lot counts, before any post-by-law permit count by zone or neighbourhood was computed. Because the code and results were committed together rather than after a separate design commit, the repository history does not independently record that order. Separating <code>R</code> from <code>RM</code> at the neighbourhood level (<code>r_control</code> beside <code>lots_r_control</code>), the three display groups and the three catch-up fits were shaped while building and reviewing the page; the headline estimate itself was left untouched.</li>
    <li><b>The zoning map.</b> City of Toronto Zoning By-law 569-2013 (<code>Zoning Area - 4326.gpkg</code>, ${fmtN(L.zoning_polygons)} polygons). The published map carries post-2023 unit labels, so <code>RM</code> polygons whose earlier two- or three-unit limits were raised to four by ${BYLAW_474} now show four. But each lot's zone category (<code>RD</code>, <code>RS</code>, <code>RT</code>, <code>RM</code>, <code>R</code>) was unchanged by the by-law. About ${fmtN(L.land_lots_outside_569_2013)} parcel addresses sit in pockets still governed by former municipal by-laws outside 569-2013 and are included in the <code>all_zones</code> check.</li>
    <li><b>Lots.</b> Municipal Address Points with <code>ADDRESS_CLASS_DESC = "Land"</code>, which gives one parcel address per property rather than secondary structure or entrance points. They are placed in 2021 DAs and the 158 neighbourhoods with <code>pipeline/places.py</code>. Baseline lot counts and doses in <code>neighbourhoods.csv</code> and <code>wards.csv</code> are held fixed as of ${day(D.lots_fixed)}, during monthly permit refreshes.</li>
    <li><b>Projects and homes.</b> The <a href="/insights/housing/">Housing page</a>'s list of 3–6 unit houseplex applications (<code>pipeline/multiplex/projects.csv</code>, retrieved ${day(D.retrieved)}, through ${MONTHS[+D.last_month.slice(5) - 1]} ${D.last_month.slice(0, 4)}), counted and dated by permit application or revision with the same rules as <a href="/experiments/sixplex/">Sixplex zoning</a>. ${(D.counted.project_zone_match_share * 100).toFixed(1)}% of projects matched an address point and zone.</li>
    <li><b>Refreshed monthly.</b> Permit counts rebuild alongside the Housing and Sixplex pages whenever new whole months of building permits arrive.</li>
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
