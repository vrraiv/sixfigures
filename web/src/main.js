import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { compose, grabMap, toBlob } from "./snapshot.js";
import { wheelZoom } from "./wheel.js";
import { Figures, classIndex } from "./figures.js";
import { cfg, initDetail, detailControls, styleFor } from "./quality.js";
import "./style.css";
import { tileSource, TILES, STYLE, BOUNDS, openingCamera, COLORS, DIVERGING, MEASURES, GROUPS, YEARS, VIEWS, refYear, lc, narrow, $, fmtMoney, fmtCount, fmtK, sign, fmtSignedMoney, fmtSignedK, fmtPts, fmtPct, fmtPctShort, fmtPP, fmtPPShort, isMoney, fmtVal, fmtMoneyShort, fmtAxis, fmtDiff, fmtDiffShort, ordinal, escapeHTML, pattern, distHTML, showInView, loadJSON, loadFailed, own, parseAt } from "./common.js";

// Boundary overlays (`make overlays`); null when the file wasn't built.
const OVERLAY_TILES = TILES.ov;


// ---- state ------------------------------------------------------------------

const select = $("measure");
const changeBy = $("changeby");
// The URL hash keeps the view shareable: #m=<measure>&y=<view>&c=<change basis>
// &da=<DAUID of the open DA>&vs=<DAUID pinned for comparison>&o=<boundary overlay>
// &at=<zoom>/<lat>/<lng>. q=auto|full|medium|low picks the map detail (quality.js);
// find=<address> runs a search on arrival.
const hashParams = new URLSearchParams(location.hash.slice(1));
initDetail(hashParams);
if (own(MEASURES, hashParams.get("m"))) select.value = hashParams.get("m");
let view = VIEWS.includes(hashParams.get("y")) ? hashParams.get("y") : "2021";
// The change-basis menu depends on the measure's unit. wantBasis is the last
// basis asked for, so "real" comes back after a visit to a rate measure.
// Money is restated in the later year's dollars: 2020 for incomes, 2021 for
// figures dated by census.
const BASES = {
  money: (m) => [["real", `Change in ${refYear(m, "2021")} dollars (inflation-adjusted)`], ["dollars", "Change in nominal dollars"], ["points", "Change in percentile rank"]],
  rate: () => [["pp", "Change in pp (percentage points)"], ["points", "Change in percentile rank"]],
};
let wantBasis = ["real", "dollars", "pp", "points"].includes(hashParams.get("c")) ? hashParams.get("c") : "real";
function syncChangeBy() {
  const m = select.value;
  const opts = BASES[MEASURES[m].unit](m);
  const v = opts.some(([k]) => k === wantBasis) ? wantBasis : opts[0][0];
  const key = `${MEASURES[m].unit}:${refYear(m, "2021")}`;
  if (changeBy.dataset.unit !== key) {
    changeBy.innerHTML = opts.map(([k, t]) => `<option value="${k}">${t}</option>`).join("");
    changeBy.dataset.unit = key;
  }
  changeBy.value = v;
}
syncChangeBy();
changeBy.addEventListener("change", () => (wantBasis = changeBy.value));
const dauidParam = (k) => (/^\d{8}$/.test(hashParams.get(k) ?? "") ? hashParams.get(k) : null);
const linkedDA = dauidParam("da");
const linkedPin = dauidParam("vs");
const linkedAt = parseAt(hashParams.get("at")); // null for a position that isn't one: the opening view then
const linkedView = linkedAt != null;
const camera = linkedAt ?? openingCamera($("map"));
document.querySelector(`input[name=year][value="${view}"]`).checked = true;
// closed to start with where it would cover much of the map: a phone, a short window
if (narrow.matches || $("map").clientHeight < 420) $("legend").open = false;

const breaks = await loadJSON(`/breaks.json?v=${__BREAKS_VERSION__}`).catch(loadFailed);
// 2015 dollars -> 2020 dollars for incomes, 2016 -> 2021 for census-dated figures
// (annual-average CPI, table 18-10-0005-01; see breaks.json).
const cpiOf = (m) => (MEASURES[m].dated === "census" ? breaks.cpi.factor_census : breaks.cpi.factor);
// breaks.json from before cpi.py had no geography (it was Canada); never let a
// stale cached copy stop the page from loading.
const cpiName = `${(breaks.cpi.geography ?? "Canada").split(",")[0]} CPI`;
const inflationPct = (m) => {
  const [a, b] = [refYear(m, "2016"), refYear(m, "2021")];
  return (breaks.cpi[b] / breaks.cpi[a] * 100 - 100).toFixed(1);
};
const dollarsOf = (m) => `${refYear(m, "2021")} dollars`;
// "2015 incomes restated in 2020 dollars", "2016 medians restated in 2021 dollars"
const restated = (m) => `${refYear(m, "2016")} ${GROUPS[MEASURES[m].group].noun} restated in ${dollarsOf(m)}`;
const cerbNote = (m) => (MEASURES[m].group === "income" ? " 2020 incomes include pandemic benefits (CERB)." : "");

const sourceOf = (v) => (v === "2016" ? "da16" : "da");
const yearOf = (v) => (v === "2016" ? "2016" : "2021");

// The tiles carry only DA numbers; the figures come apart, a small file per
// measure and census (figures.js), and are joined to the tiles by feature state.
const figures = { da: new Figures("2021"), da16: new Figures("2016") };
const groupOf = (m) => Object.keys(MEASURES).filter((k) => MEASURES[k].group === MEASURES[m].group);
// A DA's figures (those loaded so far of the current measure's group), or null
// for a DA that isn't in the figures; `source` is the tile source it came from.
const propsOf = (source, dauid) => figures[source].props(dauid, groupOf(select.value));

const map = new maplibregl.Map({
  container: "map",
  style: styleFor(STYLE),
  ...camera,
  attributionControl: { compact: true },
  // North stays up: no compass to put it back, and a right-button or two-finger
  // drag that rotated the map by accident could not be undone.
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  ...(cfg().ratio ? { pixelRatio: cfg().ratio } : {}),
});
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
// Bounded, linear wheel zoom in place of MapLibre's (see wheel.js).
wheelZoom(map);
// /census/#diag overlays the graphics driver, frame and input times, wheel events, load
// timings and a main-thread profile, and exposes the map for console measurements.
if (hashParams.has("diag")) {
  globalThis.__map = map;
  import("./diag.js").then((d) => d.diagnostics(map));
}

// ---- colouring ----------------------------------------------------------------
// Each DA's legend class is worked out here and attached to its tile feature as
// feature state `cls`: 0.. its class, SUPPRESSED (hatched), CHANGED (dotted, in
// the change view), or unset until the figures arrive. The paint expressions
// only read `cls`, so they are the same for every measure.

const SUPPRESSED = -1, CHANGED = -2;
const CLS = ["coalesce", ["feature-state", "cls"], -3];
// Pooled 2016+2021 quantile breaks: a colour means the same value in both years.
const palette = () => (view === "change" ? DIVERGING : COLORS);
const fillColor = () => ["match", CLS, ...palette().flatMap((c, i) => [i, c]), "rgba(0,0,0,0)"];

// Dollar figures in the change view are in real dollars unless "nominal" is
// chosen (also while a rate measure is shown, for its group's money rows).
const realDollars = () => changeBy.value !== "dollars";
const byPoints = () => changeBy.value === "points";
const changeStops = (m) => breaks.measures[m].change[byPoints() ? "points" : "value"];

// Change in a DA's value for measure k (null if not comparable): dollars, real
// unless nominal is chosen, or percentage points for a rate.
function valueChange(p, k) {
  if (p.rel !== 1 || p[k] == null || p[`v16_${k}`] == null) return null;
  if (!isMoney(k)) return Math.round((p[k] - p[`v16_${k}`]) * 10) / 10;
  return Math.round(p[k] - p[`v16_${k}`] * (realDollars() ? cpiOf(k) : 1));
}

// Legend class (0 = lowest) of a DA with figures p in the current view. Change is
// only defined for boundary-identical DAs published in both years.
function classOf(p, m) {
  if (view !== "change") return p[m] == null ? SUPPRESSED : classIndex(p[m], breaks.measures[m].breaks.slice(1, -1));
  if (p.rel !== 1) return CHANGED;
  const dc = valueChange(p, m);
  if (dc == null) return SUPPRESSED;
  return classIndex(byPoints() ? p[`pct_${m}`] - p[`p16_${m}`] : dc, changeStops(m));
}

// Gives every DA of the current source its class for the current measure and
// view, once that measure's figures are here. A later call supersedes a pending one.
let paintToken = 0;
async function paintView() {
  const src = sourceOf(view), m = select.value, token = ++paintToken;
  const f = figures[src];
  try {
    await f.load(m);
  } catch {
    if (token !== paintToken) return;
    // The legend already names this measure: don't leave the last one's colours under it.
    for (const dauid of f.dauids) map.removeFeatureState({ source: src, sourceLayer: "da", id: dauid }, "cls");
    paintFailed = true;
    showToast("Could not load this measure's figures. Check your connection.", 15000, { label: "Try again", run: paintView });
    return;
  }
  if (token !== paintToken) return;
  paintFailed = false;
  for (const dauid of f.dauids) {
    map.setFeatureState({ source: src, sourceLayer: "da", id: dauid }, { cls: classOf(f.props(dauid, [m]), m) });
  }
}
// A measure whose figures didn't arrive is asked for again when the connection returns.
let paintFailed = false;
addEventListener("online", () => paintFailed && paintView());


// ---- legend -----------------------------------------------------------------

// Legend model, shared by the on-page legend and the snapshot image.
function legendModel() {
  const m = select.value;
  const meta = breaks.measures[m];
  const d = MEASURES[m], money = isMoney(m);
  if (view === "change") {
    const pts = byPoints();
    const s = changeStops(m);
    const f = pts ? fmtPts : fmtDiffShort(m);
    const items = DIVERGING.map((color, i) => ({
      color,
      label: i === 0 ? `${f(s[0])} or less` : i === DIVERGING.length - 1 ? `${f(s.at(-1))} or more`
        : s[i - 1] < 0 && s[i] > 0 ? `Within ${pts ? `±${s[i]} pts` : money ? `±${fmtMoneyShort(m)(s[i])}` : `±${s[i]} pp`}` : `${f(s[i - 1])} to ${f(s[i])}`,
    }));
    const c = meta.change;
    items.push({ pattern: "dots", label: `Boundary changed since 2016 (${c.boundary_changed} DAs)` });
    items.push({ pattern: "hatch", label: `Not published in 2016 or 2021 (${c.not_published} DAs)` });
    const y16 = meta.y2016.city, y21 = meta.y2021.city;
    const real = money && realDollars();
    const years = `${refYear(m, "2016")} → ${refYear(m, "2021")}`;
    const city = d.stat === "median" || d.stat === "average" ? `City ${d.stat}` : "City as a whole";
    const cerb = d.cerb ? " 2020 incomes include one-off pandemic benefits (CERB), so much of this change reflects 2020 alone." : "";
    return {
      title: pts ? `Change in percentile rank, ${lc(d.long)}, ${years}`
        : `Change in ${lc(d.long)}, ${years}${real ? `, in ${dollarsOf(m)}` : money ? "" : ", in percentage points"}`,
      items,
      footer: pts ? `Median DA change: ${fmtPts(c.median_points)}`
        : !money ? `${city}: ${fmtPct(y16)} → ${fmtPct(y21)} (${fmtPP(Math.round((y21 - y16) * 10) / 10)})`
          : real ? `${city}: ${fmtMoney(Math.round(y16 * cpiOf(m)))} → ${fmtMoney(y21)} in ${dollarsOf(m)} (${fmtSignedMoney(Math.round(y21 - y16 * cpiOf(m)))})`
            : `${city}: ${fmtMoney(y16)} → ${fmtMoney(y21)} (${fmtSignedMoney(y21 - y16)})`,
      note: (pts ? "Percentile = rank among Toronto DAs within each census."
        : !money ? "pp = percentage points: 12% → 15% is +3 pp. Red: the share fell; blue: it rose."
          : real ? `${restated(m)}: prices rose ${inflationPct(m)}% (${cpiName}, annual averages).`
            : `Nominal dollars, not adjusted for inflation (prices rose ${inflationPct(m)}%, ${years}).`) + cerb,
    };
  }
  const y = YEARS[view];
  const stats = meta[`y${view}`];
  const b = meta.breaks;
  const fa = fmtAxis(m);
  // zero_class: a sixth or more of DAs are exactly 0, so the first class is 0 alone.
  const items = COLORS.map((color, i) => ({
    color,
    label: i === 0 ? (meta.zero_class ? fa(0) : `Under ${fa(b[1])}`) : i === COLORS.length - 1 ? `${fa(b[i])} and over` : `${fa(b[i])} – ${fa(b[i + 1])}`,
  }));
  items.push({ pattern: "hatch", label: `Suppressed (${stats.suppressed} DAs)` });
  return {
    title: d.dated === "census" ? `${d.long}, ${y.census}` : `${d.long}, ${y.income} (${y.census})`,
    items,
    footer: money ? `City of Toronto ${d.stat}: ${fmtMoney(stats.city)}` : `City of Toronto as a whole: ${fmtPct(stats.city)}`,
    note: meta.zero_class
      ? `DAs at 0% form the first class. The rest of 2016 and 2021 DAs combined are split into fifths, so a colour means the same share in both years.`
      : `Classes split 2016 and 2021 DAs combined into sixths, so a colour means the same ${money ? "dollars" : "share"} in both years.`,
  };
}

function renderLegend() {
  const lg = legendModel();
  $("legend-title").textContent = lg.title;
  // the map's name says what it shows now, not what it opened on
  map.getCanvas().setAttribute("aria-label", `Map of ${lg.title}, by dissemination area. ${MAP_KEYS}`);
  const swatch = (it) => `<span class="swatch${it.pattern ? ` ${it.pattern}` : ""}"${it.color ? ` style="background:${it.color}"` : ""}></span>`;
  // Colour classes are buttons: hover or focus previews a class, click keeps it.
  let cls = 0;
  $("legend-items").innerHTML = lg.items
    .map((it) => (it.color
      ? `<li><button type="button" class="lg-cls" data-cls="${cls++}" aria-pressed="false">${swatch(it)}${it.label}</button></li>`
      : `<li>${swatch(it)}${it.label}</li>`))
    .join("");
  $("legend-city").textContent = lg.footer;
  $("legend-note").textContent = lg.note;
}

// ---- legend as a filter -------------------------------------------------------

let focusCls = null; // class kept by a click
let previewCls = null; // class under the pointer or keyboard focus
let focusKey = null; // classes differ between level and change views and bases

function applyFocus() {
  const k = previewCls ?? focusCls;
  const src = sourceOf(view);
  const opacity = k == null ? 0.85 : ["case", ["==", CLS, k], 0.9, 0.12];
  // Without the outline layer the hovered DA pales instead: a state change on
  // the fill, which costs nothing per frame.
  map.setPaintProperty(`${src}-fill`, "fill-opacity", cfg().outline ? opacity : ["case", ["boolean", ["feature-state", "hover"], false], 0.45, opacity]);
  // The hatched and dotted fills cover every DA; opacity picks out theirs.
  const dim = k == null ? 0.9 : 0.3;
  map.setPaintProperty(`${src}-sup`, "fill-opacity", ["case", ["==", CLS, SUPPRESSED], dim, 0]);
  if (src === "da") map.setPaintProperty("da-nocmp", "fill-opacity", ["case", ["==", CLS, CHANGED], dim, 0]);
  for (const b of document.querySelectorAll(".lg-cls")) {
    const i = +b.dataset.cls;
    b.setAttribute("aria-pressed", String(i === focusCls));
    b.classList.toggle("dim", k != null && i !== k);
  }
  $("legend-filter").hidden = focusCls == null;
}

const legendItems = $("legend-items");
const clsOf = (e) => e.target.closest(".lg-cls")?.dataset.cls;
for (const ev of ["mouseover", "focusin"]) {
  legendItems.addEventListener(ev, (e) => {
    const c = clsOf(e);
    if (c == null || ev === "focusin" && !e.target.matches(":focus-visible")) return;
    previewCls = +c;
    applyFocus();
  });
}
for (const ev of ["mouseout", "focusout"]) {
  legendItems.addEventListener(ev, (e) => {
    const btn = e.target.closest(".lg-cls");
    // Moving between a button's swatch and its text isn't leaving it.
    if (!btn || e.relatedTarget && btn.contains(e.relatedTarget)) return;
    previewCls = null;
    applyFocus();
  });
}
legendItems.addEventListener("click", (e) => {
  const c = clsOf(e);
  if (c == null) return;
  focusCls = focusCls === +c ? null : +c;
  previewCls = null;
  applyFocus();
});
$("legend-all").addEventListener("click", () => {
  focusCls = previewCls = null;
  applyFocus();
});

// ---- layers -----------------------------------------------------------------

const HIT = { da: ["da-fill"], da16: ["da16-fill"] }; // the fill covers every DA
const hitLayers = () => HIT[sourceOf(view)].filter((l) => map.getLayer(l));
let firstSymbol;

function addSourceLayers(id) {
  map.addSource(id, {
    ...tileSource(TILES[id]),
    promoteId: "dauid",
    attribution: '<a href="https://www.statcan.gc.ca/">Statistics Canada</a>',
  });
  const base = { source: id, "source-layer": "da", layout: { visibility: "none" } };
  // Fills and DA outlines go beneath the boundary overlays; highlights above them.
  const under = map.getLayer(OVERLAY_FIRST) ? OVERLAY_FIRST : firstSymbol;
  // The three fills share a layout and have no filter, so MapLibre builds their
  // geometry once per tile; feature state decides which shows where (applyFocus).
  // No fill-antialias: it would draw every DA edge once more per fill layer,
  // and the line layer below outlines them anyway.
  const fill = { ...base, type: "fill", paint: { "fill-antialias": false } };
  const paint = (p) => ({ ...fill.paint, ...p });
  map.addLayer({ ...fill, id: `${id}-fill`, paint: paint({ "fill-color": "rgba(0,0,0,0)", "fill-opacity": 0.85 }) }, under);
  map.addLayer({ ...fill, id: `${id}-sup`, paint: paint({ "fill-pattern": "hatch", "fill-opacity": 0 }) }, under);
  if (id === "da") map.addLayer({ ...fill, id: "da-nocmp", paint: paint({ "fill-pattern": "dots", "fill-opacity": 0 }) }, under);
  map.addLayer({
    ...base, id: `${id}-line`, type: "line",
    paint: { "line-color": "#ffffff", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.2, 14, 1] },
  }, under);
  // One layer outlines the hovered, pinned and selected DAs (selected wins, then pinned).
  const flag = (k) => ["boolean", ["feature-state", k], false];
  map.addLayer({
    ...base, id: `${id}-mark`, type: "line",
    paint: {
      "line-color": ["case", flag("selected"), "#eb6834", flag("pinned"), "#7a3db8", "#1a1a19"],
      "line-width": ["case", flag("selected"), 3, flag("pinned"), 3, flag("hover"), 2, 0],
    },
  }, firstSymbol);
  for (const layer of HIT[id]) {
    map.on("mousemove", layer, onHover);
    map.on("mouseleave", layer, onLeave);
    map.on("click", layer, onClick);
  }
}

// ---- boundary overlays ----------------------------------------------------------
// Outlines and labels of City neighbourhoods, wards and FSAs over the DAs, one at
// a time. The control lists only the layers overlays.pmtiles holds (FSAs need a
// StatCan file the pipeline can't always download).

const OVERLAYS = {
  nbhd: { name: "Neighbourhoods", labelMinzoom: 11.5 },
  ward: { name: "Wards", labelMinzoom: 9.5 },
  fsa: { name: "Postal areas (FSA)", labelMinzoom: 10.5 },
};
const OVERLAY_FIRST = `ov-${Object.keys(OVERLAYS)[0]}`;
let overlay = own(OVERLAYS, hashParams.get("o")) ? hashParams.get("o") : "none";

// Added for every kind right after the 2021 DA layers, so the 2016 layers (added
// later) can be slotted beneath them; a kind missing from the tiles draws nothing.
function addOverlayLayers() {
  if (!OVERLAY_TILES) return;
  map.addSource("ov", tileSource(OVERLAY_TILES));
  const font = map.getStyle().layers.find((l) => l.type === "symbol" && l.layout?.["text-font"])?.layout["text-font"]
    ?? ["Noto Sans Regular"];
  for (const [k, o] of Object.entries(OVERLAYS)) {
    map.addLayer({
      id: `ov-${k}`, type: "line", source: "ov", "source-layer": k, layout: { visibility: "none", "line-join": "round" },
      paint: { "line-color": "#1a1a19", "line-opacity": 0.8, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 14, 2.2] },
    }, "da-mark");
    map.addLayer({
      id: `ov-${k}-label`, type: "symbol", source: "ov", "source-layer": `${k}_label`, minzoom: o.labelMinzoom,
      layout: {
        visibility: "none", "text-field": ["get", "label"], "text-font": font, "text-max-width": 8,
        "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 14, 14], "symbol-sort-key": ["-", 0, ["get", "area_km2"]],
      },
      paint: { "text-color": "#1a1a19", "text-halo-color": "rgba(255, 255, 255, 0.9)", "text-halo-width": 1.5 },
    });
  }
  const kinds = Object.keys(OVERLAYS).filter((k) => OVERLAY_TILES.layers.includes(k));
  if (!kinds.length) return;
  if (!kinds.includes(overlay)) overlay = "none";
  const radio = (v, label) => `<label><input type="radio" name="overlay" value="${v}"${v === overlay ? " checked" : ""} /> ${label}</label>`;
  $("overlay-opts").innerHTML = [radio("none", "None"), ...kinds.map((k) => radio(k, OVERLAYS[k].name))].join("");
  $("overlays").hidden = false;
  applyOverlay();
}

function applyOverlay() {
  for (const k of Object.keys(OVERLAYS)) {
    for (const l of [`ov-${k}`, `ov-${k}-label`]) map.setLayoutProperty(l, "visibility", k === overlay ? "visible" : "none");
  }
  writeHash();
}

$("overlay-opts").addEventListener("change", (e) => {
  overlay = e.target.value;
  applyOverlay();
});

// The 2016 tiles (~1.8 MB) load only when someone first switches to 2016.
function ensureSource(id) {
  if (!map.getSource(id)) addSourceLayers(id);
}

function applyView() {
  syncChangeBy();
  const m = select.value;
  const src = sourceOf(view);
  ensureSource(src);
  for (const id of ["da", "da16"]) {
    if (!map.getSource(id)) continue;
    const vis = id === src ? "visible" : "none";
    for (const l of ["fill", "sup", "line", ...(id === "da" ? ["nocmp"] : [])]) {
      map.setLayoutProperty(`${id}-${l}`, "visibility", l === "nocmp" && view !== "change" ? "none" : vis);
    }
  }
  syncMark();
  map.setPaintProperty(`${src}-fill`, "fill-color", fillColor());
  paintView();
  changeBy.hidden = view !== "change";
  renderLegend();
  // A kept class survives a change of measure or census, not a change of classes
  // (level <-> change view, value <-> percentile points).
  const key = view === "change" ? `change-${byPoints() ? "points" : "value"}` : "level";
  if (key !== focusKey) focusCls = previewCls = null;
  focusKey = key;
  applyFocus();
  tooltip.hidden = true;
  writeHash();
}

// ---- map detail (quality.js) ------------------------------------------------

// The highlight outline (`-mark`) draws every DA's edges at width 0 to be
// ready for a hover, which costs a pass over all of them each frame. Below
// full detail it stays hidden and a second copy of the tiles (`-hl`, made on
// first need) outlines only the selected (clicked or found) and pinned DAs
// through a filter: each change re-reads the tiles on the worker, nothing per
// frame.
function syncMark() {
  const src = sourceOf(view);
  const full = cfg().outline;
  for (const id of ["da", "da16"]) {
    if (map.getLayer(`${id}-mark`)) map.setLayoutProperty(`${id}-mark`, "visibility", full && id === src ? "visible" : "none");
    if (map.getLayer(`${id}-hl`)) map.setLayoutProperty(`${id}-hl`, "visibility", !full && id === src ? "visible" : "none");
  }
  if (full) return;
  const orange = [...new Set(selected.filter((s) => s.source === src).map((s) => s.id))];
  const purple = pinned?.source === src && !orange.includes(pinned.dauid) ? [pinned.dauid] : [];
  if (!orange.length && !purple.length && !map.getLayer(`${src}-hl`)) return;
  ensureHighlight(src);
  map.setFilter(`${src}-hl`, ["in", ["get", "dauid"], ["literal", [...orange, ...purple]]]);
  map.setPaintProperty(`${src}-hl`, "line-color", ["match", ["get", "dauid"], orange.length ? orange : "", "#eb6834", "#7a3db8"]);
}

// The level's own effects on this page: outline zoom range, highlights, focus.
const detailUI = detailControls(map, {
  apply: (c) => {
    for (const id of ["da", "da16"]) {
      if (map.getLayer(`${id}-line`)) map.setLayerZoomRange(`${id}-line`, c.lineMinzoom, 24);
    }
    syncMark();
    if (map.getLayer(`${sourceOf(view)}-fill`)) applyFocus();
  },
});

function ensureHighlight(id) {
  if (map.getSource(`${id}-hl`)) return;
  map.addSource(`${id}-hl`, tileSource(TILES[id]));
  map.addLayer({
    id: `${id}-hl`, type: "line", source: `${id}-hl`, "source-layer": "da",
    filter: ["in", ["get", "dauid"], ["literal", []]],
    paint: { "line-color": "#eb6834", "line-width": 3 },
  }, firstSymbol);
}


let mapMoved = false; // keep the opening view out of links until the map moves
function writeHash() {
  syncMark();
  const h = new URLSearchParams({ m: select.value, y: view });
  if (view === "change") h.set("c", changeBy.value);
  if (current) h.set("da", current.dauid);
  if (pinned) h.set("vs", pinned.dauid);
  if (overlay !== "none") h.set("o", overlay);
  if (hashParams.has("diag")) h.set("diag", "");
  if (mapMoved || linkedView) {
    const { lng, lat } = map.getCenter();
    h.set("at", `${map.getZoom().toFixed(2)}/${lat.toFixed(5)}/${lng.toFixed(5)}`);
  }
  history.replaceState(null, "", `#${h.toString().replaceAll("%2F", "/")}`);
}

async function setView(next) {
  const fromSrc = sourceOf(view);
  view = next;
  applyView();
  const toSrc = sourceOf(view);
  if (fromSrc === toSrc) {
    if (current) showDetails(current.source, current.dauid, current.lngLat, current.note);
    return;
  }
  // Different boundary set: outlines and search messages refer to the old one.
  const carry = current;
  clearSelection();
  closeDetails();
  carryPin(toSrc);
  setStatus("");
  if (!carry) return;
  // Carry the selected DA across only when its boundary is the same in both years.
  const { dauid, lngLat, note } = carry;
  if (figures[fromSrc].props(dauid)?.rel !== 1) {
    setStatus(`DA ${dauid}'s boundary changed between 2016 and 2021, so it has no direct counterpart. Click a DA to see its figures.`);
    return;
  }
  // Whether the other census has this DA is in its figures; the tiles only know the ones in view.
  const there = await figures[toSrc].load().then((f) => !!f.props(dauid), () => false);
  if (view !== next || !there) return; // toggled again while waiting, or not a DA of that census
  select_(toSrc, [dauid]);
  showDetails(toSrc, dauid, lngLat, note);
}

// ---- hover + details --------------------------------------------------------

const tooltip = document.createElement("div");
tooltip.className = "tooltip";
tooltip.hidden = true;
document.body.append(tooltip);

const MAP_KEYS = "Arrow keys pan, plus and minus zoom, Enter opens the area at the centre, Escape closes it.";
let hover = null; // { source, id }
let current = null; // { source, dauid, lngLat, note } of the shown DA
let detailsToken = 0; // bumped by each showDetails and by closeDetails: a stale load drops its result
// Not closeOnClick: its map click handler runs after the layer's and would
// close the popup that a click on another DA has just filled.
const popup = new maplibregl.Popup({ maxWidth: "380px", focusAfterOpen: false, closeOnClick: false });
popup.on("close", () => {
  if (narrow.matches) return;
  current = null;
  writeHash();
});

function setHover(source, id) {
  if (hover?.source === source && hover?.id === id) return;
  if (hover) map.setFeatureState({ source: hover.source, sourceLayer: "da", id: hover.id }, { hover: false });
  hover = id == null ? null : { source, id };
  if (hover) map.setFeatureState({ source, sourceLayer: "da", id }, { hover: true });
}

function tooltipText(p) {
  const m = select.value;
  let v;
  if (view === "change") {
    if (p.rel !== 1) v = "Boundary changed";
    else if (p[m] == null || p[`v16_${m}`] == null) v = "Not published";
    else v = `${fmtDiff(m, valueChange(p, m))}${isMoney(m) && realDollars() ? ` (${refYear(m, "2021")} $)` : ""} · ${fmtPts(p[`pct_${m}`] - p[`p16_${m}`])}`;
  } else {
    v = p[m] == null ? "Suppressed" : fmtVal(m, p[m]);
  }
  return `${v} · DA ${p.dauid}, in ${p.nbhd}`;
}

// The tooltip line for a tile feature; just its number until its figures are here.
function featureText(f) {
  const p = propsOf(f.source, f.id);
  return p && figures[f.source].has(select.value) ? tooltipText(p) : `DA ${f.id}`;
}

function onHover(e) {
  const f = e.features[0];
  setHover(f.source, f.id);
  map.getCanvas().style.cursor = "pointer";
  tooltip.textContent = featureText(f);
  tooltip.style.transform = `translate(${e.originalEvent.clientX + 14}px, ${e.originalEvent.clientY + 14}px)`;
  tooltip.hidden = narrow.matches;
}

function onLeave() {
  setHover(null, null);
  map.getCanvas().style.cursor = "";
  tooltip.hidden = true;
}

function onClick(e) {
  const f = e.features[0];
  tooltip.hidden = true;
  clearSelection();
  // Keep the clicked DA outlined, so its borders show in snapshots too.
  select_(f.source, [f.id]);
  showDetails(f.source, f.id, e.lngLat);
}

// DAs have no names. The details are headed by what a reader knows the place as: the address
// or intersection they searched for, else the City neighbourhood that covers most of the DA;
// the DA's number, which is what the census calls it, follows underneath.
function placeHeading(p, note) {
  const found = note?.startsWith(FOUND) ? note.slice(FOUND.length) : null;
  const da = `Dissemination area ${p.dauid}${view === "2016" ? " (2016 boundary)" : ""}`;
  const where = p.nbhd2 ? `mostly in ${p.nbhd}, partly in ${p.nbhd2}` : `in ${p.nbhd}`;
  return { heading: found ?? p.nbhd, sub: found ? `${da}, ${where}` : p.nbhd2 ? `${da}, ${where}` : `${da} · City neighbourhood ${p.nbhd_id}`, note: found ? null : note };
}
const FOUND = "Search result: ";

/**
 * The figures for one DA in the current view, as plain data: used for the
 * popup / bottom sheet and the snapshot side panel.
 */
function detailsModel(p, note) {
  const m = select.value;
  const meta = breaks.measures[m];
  const d = MEASURES[m], money = isMoney(m);
  const group = Object.entries(MEASURES).filter(([, x]) => x.group === d.group);
  const fine = ["Percentile = share of Toronto DAs with an equal or lower value, within each census.",
    "DAs have no official names; the neighbourhood shown is the City of Toronto neighbourhood covering most of the DA."];
  const lines = [];
  let columns, rows;
  if (view === "change") {
    columns = [refYear(m, "2016"), refYear(m, "2021"), money && realDollars() ? "Real chg" : "Change", "Pctl pts"];
    rows = group.map(([k, x]) => {
      const dc = valueChange(p, k);
      return {
        label: x.short, selected: k === m,
        cells: [fmtVal(k, p[`v16_${k}`]), fmtVal(k, p[k]),
          fmtDiff(k, dc), dc == null ? "—" : fmtPts(p[`pct_${k}`] - p[`p16_${k}`])],
      };
    });
    if (p.rel !== 1) {
      lines.push({ note: true, text: "This DA's boundary changed between 2016 and 2021, so no change is reported. Switch to 2016 to see the 2016 areas here." });
    } else if (p[m] != null && p[`v16_${m}`] != null) {
      lines.push({ text: `Percentile rank for ${lc(d.short)}: ${ordinal(p[`p16_${m}`])} in 2016 → ${ordinal(p[`pct_${m}`])} in 2021.` });
    } else {
      lines.push({ note: true, text: "This measure was not published for this DA in 2016 or 2021 (small population or data-quality rules), so no change is reported." });
    }
    lines.push({
      note: true,
      text: !money
        ? `Change in percentage points (pp): 12% → 15% is +3 pp.${d.cerb ? " 2020 incomes include one-off pandemic benefits (CERB), which raised transfer income and lowered low-income rates that year." : ""}`
        : realDollars()
          ? `"Real chg" is the change after inflation: ${refYear(m, "2016")} ${GROUPS[d.group].noun} × ${cpiOf(m)} (prices rose ${inflationPct(m)}%, ${cpiName}).${cerbNote(m)}`
          : `Nominal dollars, not adjusted for inflation (prices rose ${inflationPct(m)}%, ${refYear(m, "2016")} → ${refYear(m, "2021")}).${cerbNote(m)}`,
    });
    lines.push({ text: `Population 2021: ${fmtCount(p.pop21)} · Households: ${fmtCount(p.hh)}` });
  } else {
    const y = YEARS[view];
    columns = [GROUPS[d.group].col, "Percentile"];
    rows = group.map(([k, x]) => ({
      label: x.short, selected: k === m,
      cells: [fmtVal(k, p[k]), p[`pct_${k}`] == null ? "—" : ordinal(p[`pct_${k}`])],
    }));
    const v = p[m];
    const cm = meta[`y${view}`].city;
    const cityWord = money ? `city ${d.stat}` : `city-wide ${d.stat}`;
    if (v != null) lines.push({ text: `${v >= cm ? "Above" : "Below"} the ${refYear(m, view)} ${cityWord} of ${fmtVal(m, cm)} for this measure.` });
    if (p[m] == null) lines.push({ note: true, text: "This measure is suppressed for this DA by Statistics Canada (small population or data-quality rules). It is shown hatched, not as zero." });
    if (view === "2021" && p.rel === 1 && v != null && p[`v16_${m}`] != null) {
      const v16 = p[`v16_${m}`];
      const pctl = `${fmtPts(p[`pct_${m}`] - p[`p16_${m}`])} in percentile rank`;
      lines.push({
        text: money
          ? `Since ${refYear(m, "2016")}: ${fmtSignedMoney(v - v16)} (from ${fmtMoney(v16)}), ${fmtSignedMoney(Math.round(v - v16 * cpiOf(m)))} after inflation, ${pctl}.`
          : `Since ${refYear(m, "2016")}: ${fmtPP(Math.round((v - v16) * 10) / 10)} (from ${fmtPct(v16)}), ${pctl}.${d.cerb ? " 2020 includes one-off pandemic benefits (CERB)." : ""}`,
      });
    }
    if (p.rel !== 1) lines.push({ note: true, text: `This DA's boundary changed between 2016 and 2021, so ${view === "2016" ? "2021" : "2016"} figures cannot be compared directly.` });
    lines.push({ text: `Population ${view}: ${fmtCount(p[y.pop])} · Households: ${fmtCount(p.hh)}` });
  }
  return {
    compare: compareModel(p),
    pinnedHere: pinned?.dauid === p.dauid,
    dist: distModel(p),
    ...placeHeading(p, note),
    columns,
    rows,
    lines,
    fine,
  };
}

/**
 * Where the DA sits among all Toronto DAs for the current measure and view:
 * a histogram from breaks.json, with a reference line at the city median (or
 * at zero for change).
 */
function distModel(p) {
  const m = select.value;
  const meta = breaks.measures[m];
  const d = MEASURES[m], money = isMoney(m);
  if (view === "change") {
    const pts = byPoints();
    const value = pts ? (valueChange(p, m) == null ? null : p[`pct_${m}`] - p[`p16_${m}`]) : valueChange(p, m);
    if (value == null) return null;
    const unit = pts ? " (percentile points)" : !money ? " (percentage points)" : realDollars() ? ` (${dollarsOf(m)})` : "";
    return {
      hist: meta.hist.change[changeBy.value],
      value,
      ref: 0,
      fmt: pts ? fmtPts : fmtDiffShort(m),
      caption: `Change across the ${fmtCount(meta.change.comparable)} comparable Toronto DAs${unit}. This DA is in orange. The line marks no change.`,
    };
  }
  if (p[m] == null) return null;
  const stats = meta[`y${view}`];
  const city = money ? `city ${d.stat}` : "city as a whole";
  return {
    hist: meta.hist[view],
    value: p[m],
    ref: stats.city,
    fmt: fmtAxis(m),
    zero: money ? "$0" : "0%",
    max: money ? Infinity : 100,
    caption: `${d.long} across ${fmtCount(stats.n)} Toronto DAs, ${refYear(m, view)}. This DA is in orange. The line marks the ${city} (${fmtVal(m, stats.city)}).`,
  };
}


// ---- compare with a pinned DA -------------------------------------------------

let pinned = null; // { source, dauid }

function compareModel(p) {
  if (!pinned || pinned.dauid === p.dauid || pinned.source !== sourceOf(view)) return null;
  const q = propsOf(pinned.source, pinned.dauid);
  if (!q) return null;
  const m = select.value, money = isMoney(m);
  const change = view === "change", pts = change && byPoints();
  const val = (x, k) => {
    if (!change) return x[k];
    const dc = valueChange(x, k);
    return pts && dc != null ? x[`pct_${k}`] - x[`p16_${k}`] : dc;
  };
  const fmt = (k, v) => (!change ? fmtVal(k, v) : pts ? fmtPts(v) : fmtDiff(k, v));
  // differences of rates in percentage points; round away float noise
  const diff = (k, v) => (pts ? fmtPts(v) : fmtDiff(k, isMoney(k) ? v : Math.round(v * 10) / 10));
  const group = Object.entries(MEASURES).filter(([, x]) => x.group === MEASURES[m].group);
  const years = `${refYear(m, "2016")} → ${refYear(m, "2021")}`;
  return {
    title: `Compared with pinned DA ${q.dauid}, ${q.nbhd}`,
    columns: ["Pinned", "This DA", "Difference"],
    rows: group.map(([k, d]) => {
      const a = val(q, k), b = val(p, k);
      return { label: d.short, selected: k === m, cells: [fmt(k, a), fmt(k, b), a == null || b == null ? "—" : diff(k, b - a)] };
    }),
    note: !change ? `${GROUPS[MEASURES[m].group].noun.replace(/^./, (c) => c.toUpperCase())}, ${refYear(m, view)}.`
      : `Change ${years}, ${pts ? "in percentile points" : !money ? "in percentage points" : realDollars() ? `in ${dollarsOf(m)}` : "in nominal dollars"}.`,
  };
}

function setPin(next) {
  if (pinned) map.setFeatureState({ source: pinned.source, sourceLayer: "da", id: pinned.dauid }, { pinned: false });
  pinned = next;
  if (pinned) map.setFeatureState({ source: pinned.source, sourceLayer: "da", id: pinned.dauid }, { pinned: true });
  const chip = $("pinchip");
  chip.hidden = !pinned;
  chip.innerHTML = pinned
    ? `<span>Comparing with <strong>DA ${escapeHTML(pinned.dauid)}</strong>, ${escapeHTML(propsOf(pinned.source, pinned.dauid)?.nbhd ?? "")}. ${narrow.matches ? "Tap" : "Click"} another DA.</span> <button type="button" class="unpin">Unpin</button>`
    : "";
  if (current) showDetails(current.source, current.dauid, current.lngLat, current.note);
  else writeHash();
}

// The pinned DA follows a switch between 2016 and 2021 boundaries only when its
// boundary is the same in both.
async function carryPin(toSrc) {
  if (!pinned || pinned.source === toSrc) return;
  const { source, dauid } = pinned;
  setPin(null);
  if (figures[source].props(dauid)?.rel !== 1) {
    showToast(`Unpinned DA ${dauid}: its boundary changed between 2016 and 2021.`, 5000);
    return;
  }
  const there = await figures[toSrc].load().then((f) => !!f.props(dauid), () => false);
  if (sourceOf(view) !== toSrc) return; // toggled back while waiting
  if (there) setPin({ source: toSrc, dauid });
  else showToast(`Unpinned DA ${dauid}: its figures for the other census did not load. Pin it again.`, 5000);
}

document.addEventListener("click", (e) => {
  if (e.target.closest(".unpin")) return setPin(null);
  if (!e.target.closest(".pinbtn") || !current) return;
  setPin(pinned?.dauid === current.dauid ? null : { source: current.source, dauid: current.dauid });
  // On phones the sheet covers most of the map; get it out of the way so the
  // second DA can be tapped. The pin chip says what to do next.
  if (pinned && narrow.matches) closeDetails();
});

function compareHTML(c) {
  const head = `<tr><th></th>${c.columns.map((x) => `<th>${x}</th>`).join("")}</tr>`;
  const body = c.rows.map((r) => `<tr class="${r.selected ? "sel" : ""}"><th scope="row">${r.label}</th>${r.cells.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("");
  return `<section class="compare" aria-label="Comparison with the pinned DA">
      <h3>${escapeHTML(c.title)}</h3>
      <table class="dt wide"><thead>${head}</thead><tbody>${body}</tbody></table>
      <p class="fine">${escapeHTML(c.note)} Difference = this DA minus the pinned one.</p>
    </section>`;
}

function detailsHTML(d) {
  const head = `<tr><th></th>${d.columns.map((c) => `<th>${c}</th>`).join("")}</tr>`;
  const body = d.rows.map((r) => `<tr class="${r.selected ? "sel" : ""}"><th scope="row">${r.label}</th>${r.cells.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("");
  return `${d.note ? `<p class="found">${escapeHTML(d.note)}</p>` : ""}
    <h2>${escapeHTML(d.heading)}</h2>
    <p class="place">${escapeHTML(d.sub)}</p>
    <table class="dt${d.columns.length > 2 ? " wide" : ""}"><thead>${head}</thead><tbody>${body}</tbody></table>
    ${d.compare ? compareHTML(d.compare) : ""}
    ${d.dist ? distHTML(d.dist) : ""}
    ${d.lines.map((l) => `<p class="${l.note ? "note" : "cmp"}">${escapeHTML(l.text)}</p>`).join("")}
    <p class="fine">${d.fine.map(escapeHTML).join(" ")}</p>
    <div class="detail-actions">
      <button type="button" class="copylink">Copy link to this DA</button>
      <button type="button" class="pinbtn">${d.pinnedHere ? "Unpin" : d.compare ? "Pin this DA instead" : "Pin to compare"}</button>
    </div>`;
}

// Opens a DA's details once its group's figures are here; a later call for
// another DA (or the same one in a new view) supersedes a pending one.
async function showDetails(source, dauid, lngLat, note) {
  const token = ++detailsToken;
  try {
    await figures[source].load(...groupOf(select.value));
  } catch {
    if (token === detailsToken) showToast("Could not load this DA's figures. Check your connection.", 15000, { label: "Try again", run: () => showDetails(source, dauid, lngLat, note) });
    return;
  }
  if (token !== detailsToken) return;
  // Meanwhile the census may have been switched (this DA belongs to the other boundary set)
  // or the measure changed to a group whose figures aren't here yet.
  if (source !== sourceOf(view)) return;
  if (!figures[source].has(...groupOf(select.value))) return showDetails(source, dauid, lngLat, note);
  const props = propsOf(source, dauid);
  if (!props) return;
  const html = detailsHTML(detailsModel(props, note));
  if (narrow.matches) {
    popup.remove();
    $("sheet-body").innerHTML = html;
    $("sheet").hidden = false;
  } else {
    $("sheet").hidden = true;
    popup.setLngLat(lngLat).setHTML(html);
    // addTo() on an open popup closes it first, and the close handler would
    // clear `current`; so only add it when it isn't already showing.
    if (!popup.isOpen()) popup.addTo(map);
  }
  current = { source, dauid, lngLat, note };
  writeHash();
  showInView(map, { popup, sheet: $("sheet"), lngLat });
}

function closeDetails() {
  detailsToken++; // a showDetails still waiting for its figures must not reopen them
  popup.remove();
  $("sheet").hidden = true;
  current = null;
  writeHash();
}

// Popup and bottom sheet both carry a "Copy link" button; the hash already
// names the view, the open DA and the map position.
document.addEventListener("click", async (e) => {
  if (!e.target.closest(".copylink")) return;
  try {
    await navigator.clipboard.writeText(location.href);
    showToast("Link copied. It opens this view with this DA selected.", 3000);
  } catch {
    showToast("Could not copy the link. Copy the address bar instead.", 4000);
  }
});

// A shared link's DA: outline it and open its details once its tile has loaded.
async function openLinkedDA(dauid) {
  const source = sourceOf(view);
  await idle();
  const parts = map.querySourceFeatures(source, { sourceLayer: "da", filter: ["==", ["get", "dauid"], dauid] });
  if (parts.length) {
    // A DA can be split across tiles; centre the popup on all of its pieces.
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const walk = (c) => {
      if (typeof c[0] !== "number") return c.forEach(walk);
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    };
    for (const f of parts) walk(f.geometry.coordinates);
    select_(source, [dauid]);
    showDetails(source, dauid, { lng: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 });
    return;
  }
  // Not in view (or dropped at this zoom): find it like a DA-number search.
  try {
    await loadIndex();
  } catch {
    return;
  }
  const res = index.resolve(dauid);
  if (res.status === "match") goTo(res.results[0], "da");
  else setStatus(`The linked DA ${dauid} is not a City of Toronto dissemination area.`, "error");
}

// A shared link's pinned DA (vs=): pin it once its tile has loaded.
async function pinLinkedDA(dauid) {
  const source = sourceOf(view);
  // by the figures, so a pin outside this screen's view (a phone opening a desktop's link) is kept
  const there = await figures[source].load().then((f) => !!f.props(dauid), () => null);
  if (sourceOf(view) !== source) return;
  if (there) setPin({ source, dauid });
  else showToast(there == null ? `The link's pinned DA ${dauid} could not be checked: its figures did not load.` : `The link's pinned DA ${dauid} is not a dissemination area of the ${yearOf(view)} Census, so nothing is pinned.`, 5000);
}

$("sheet-close").addEventListener("click", closeDetails);

// ---- keyboard and screen readers -----------------------------------------------
// MapLibre already pans with the arrow keys and zooms with + and −. While the map
// has keyboard focus a crosshair marks its centre (CSS); the DA under it is
// announced after each move, Enter or Space opens it and Escape closes it.

const canvas = map.getCanvas();
if (!canvas.hasAttribute("aria-label")) canvas.setAttribute("aria-label", `Map of income and housing by dissemination area. ${MAP_KEYS}`);
const live = $("map-live");

function centreDA() {
  if (!map.getSource("da")) return null;
  const [f] = map.queryRenderedFeatures([canvas.clientWidth / 2, canvas.clientHeight / 2], { layers: hitLayers() });
  return f ?? null;
}

const announce = (text) => (live.textContent = text);
const centreText = () => {
  const f = centreDA();
  return f ? featureText(f) : "No dissemination area at the map centre.";
};

map.on("moveend", () => {
  if (document.activeElement === canvas) announce(centreText());
});
canvas.addEventListener("focus", () => {
  if (canvas.matches(":focus-visible")) announce(centreText());
});
// Chrome keeps :focus-visible on a canvas clicked while focused; the crosshair
// is for keyboard use, so pointer use hides it until the next key.
const wrap = document.querySelector(".map-wrap");
canvas.addEventListener("pointerdown", () => wrap.classList.add("pointing"));
canvas.addEventListener("keydown", (e) => {
  wrap.classList.remove("pointing");
  if (e.key === "Escape" && current) {
    closeDetails();
    announce("Closed the area's details.");
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const f = centreDA();
    if (!f) return announce("No dissemination area at the map centre.");
    clearSelection();
    select_(f.source, [f.id]);
    showDetails(f.source, f.id, map.getCenter());
    announce(`Opened ${featureText(f)}.`);
  }
});

// ---- load -------------------------------------------------------------------

// The data layers go in as soon as the style is parsed, before the basemap's own
// tiles, sprite and glyphs arrive, so the DA tiles download and parse alongside them.
map.once("style.load", () => {
  map.addImage("hatch", pattern("hatch"), { pixelRatio: 2 });
  map.addImage("dots", pattern("dots"), { pixelRatio: 2 });
  // Draw data beneath the basemap's labels.
  firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  addSourceLayers("da");
  addOverlayLayers();
  // a census picked before the style arrived (the radios work from the start)
  view = document.querySelector("input[name=year]:checked")?.value ?? view;
  ready = true;
  applyView();
  detailUI.apply();
});

// The controls answer as soon as the layers are in (style.load), not at MapLibre's `load`, which
// waits for every tile: on a slow connection that is long after the page looks ready. A choice
// made before then is read from the controls when the layers go in.
let ready = false;
for (const control of [select, changeBy]) {
  control.addEventListener("change", () => {
    if (!ready) return;
    applyView();
    if (current) showDetails(current.source, current.dauid, current.lngLat, current.note);
  });
}
for (const r of document.querySelectorAll("input[name=year]")) {
  r.addEventListener("change", () => r.checked && ready && setView(r.value));
}

map.on("load", () => {
  // A click off every DA closes the popup (the bottom sheet has its own ×).
  map.on("click", (e) => {
    if (!map.queryRenderedFeatures(e.point, { layers: hitLayers() }).length) popup.remove();
  });
  map.on("moveend", () => {
    mapMoved = true;
    writeHash();
  });
  if (linkedPin) pinLinkedDA(linkedPin);
  if (linkedDA) openLinkedDA(linkedDA);
});

// ---- search -----------------------------------------------------------------
// The address index (~4.7 MB, ~1.1 MB compressed) loads on first use only.

const form = $("search");
const input = $("q");
const suggestBox = $("suggest");
const statusBox = $("search-status");
const HELP = `Type a street address (100 Queen St W), an intersection (Yonge & Bloor), a neighbourhood (Annex) or a DA number.
  Only official City of Toronto addresses are listed.`;
let index = null;
let indexPromise = null;
let selected = []; // [{ source, id }] outlined in orange
let marker = null;
let typing; // typeahead debounce timer

function loadIndex() {
  indexPromise ??= (async () => {
    setStatus("Loading the City of Toronto address list…");
    const [{ SearchIndex }, doc] = await Promise.all([
      import("./search.js"),
      fetch(`/search.json?v=${__SEARCH_VERSION__}`).then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }),
    ]);
    index = new SearchIndex(doc);
    setStatus(!input.value && document.activeElement === input ? HELP : "");
    return index;
  })().catch((err) => {
    indexPromise = null;
    setStatus("Could not load the address list. Check your connection and try again.", "error");
    throw err;
  });
  return indexPromise;
}

function setStatus(msg, kind = "info", extra = "") {
  statusBox.hidden = !msg;
  statusBox.className = `search-status ${kind}`;
  statusBox.innerHTML = msg ? `<p>${escapeHTML(msg)}</p>${extra}` : "";
}

function clearSelection() {
  for (const { source, id } of selected) map.setFeatureState({ source, sourceLayer: "da", id }, { selected: false });
  selected = [];
  marker?.remove();
  marker = null;
}

// Outline DAs (by DAUID) on one source.
function select_(source, ids) {
  for (const id of ids) {
    map.setFeatureState({ source, sourceLayer: "da", id }, { selected: true });
    selected.push({ source, id });
  }
}

const SHEET_STRIP = 150; // px of map the phone's details sheet leaves above itself at its tallest (style.css .sheet)
const idle = () => new Promise((resolve) => (map.loaded() && !map.isMoving() ? resolve() : map.once("idle", resolve)));

async function goTo(hit, kind) {
  if (!map.getSource("da")) await new Promise((resolve) => map.once("load", resolve));
  clearSelection();
  closeDetails();
  // In the 2016 view, translate 2021 DAs to 2016 DAs through the official
  // correspondence; a redrawn boundary is never resolved to a single DA.
  let das = hit.das.map((i) => index.da(i));
  let redrawn = false;
  if (hit.da16) {
    if (view !== "2016") {
      setStatus(`DA ${hit.da16.dauid} existed only in the 2016 Census (its boundary was redrawn). Switch to 2016 to see it.`);
      return;
    }
    das = [hit.da16];
  } else if (view === "2016") ({ das, redrawn } = index.in2016(hit.das));
  const source = sourceOf(view);
  select_(source, das.map((d) => d.dauid));
  if (hit.point) {
    const el = document.createElement("div");
    el.className = "pin";
    marker = new maplibregl.Marker({ element: el }).setLngLat(hit.point).addTo(map);
  }
  const b = das.reduce((a, d) => [Math.min(a[0], d.bbox[0]), Math.min(a[1], d.bbox[1]), Math.max(a[2], d.bbox[2]), Math.max(a[3], d.bbox[3])],
    [Infinity, Infinity, -Infinity, -Infinity]);
  // On a phone one DA's details open in the sheet, which covers the map but for a strip at the
  // top (style.css .sheet): fit the DA into that strip, so all of it shows above the sheet.
  const strip = narrow.matches && das.length === 1 ? { top: 20, left: 32, right: 32, bottom: Math.max(20, map.getContainer().clientHeight - SHEET_STRIP + 16) } : null;
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: strip ?? (narrow.matches ? 40 : 80), maxZoom: 15, duration: 900 });
  await idle();
  if (sourceOf(view) !== source) return; // the census was switched during the flight: these are the other one's DAs

  const label = hit.detail ? `${hit.label}, ${hit.detail}` : hit.label;
  if (das.length > 1) {
    const where = redrawn ? "covered this location in 2016 (boundaries were redrawn by 2021)"
      : kind === "intersection" ? "meet at this intersection" : "share this address";
    setStatus(`${label}: ${das.length} dissemination areas ${where} (outlined in orange). Click or tap one to see its figures.`);
    return;
  }
  const [f] = map.querySourceFeatures(source, { sourceLayer: "da", filter: ["==", ["get", "dauid"], das[0].dauid] });
  if (!f) {
    setStatus(`Found ${label} in DA ${das[0].dauid}, but its map data did not load. Try zooming in.`, "error");
    return;
  }
  setStatus("");
  const [lng, lat] = hit.point ?? das[0].point;
  showDetails(source, das[0].dauid, { lng, lat }, kind === "da" ? null : `${FOUND}${label}`);
}

function renderChoices(res) {
  const what = res.kind === "intersection" ? "intersections match" : "places have that address";
  const items = res.results.map((h, i) =>
    `<li><button type="button" data-i="${i}">${escapeHTML(h.label)}${h.detail ? ` <span>${escapeHTML(h.detail)}</span>` : ""}</button></li>`);
  const more = res.more ? `<p class="hint">${res.more} more not shown. Add a street type or direction to narrow it down.</p>` : "";
  setStatus(`${res.results.length} ${what}. Pick one:`, "info", `<ul class="choices">${items.join("")}</ul>${more}`);
  statusBox.querySelectorAll("button[data-i]").forEach((btn) =>
    btn.addEventListener("click", () => goTo(res.results[+btn.dataset.i], res.kind)));
}

async function runSearch(text) {
  clearTimeout(typing); // a pending typeahead must not reopen over the results
  hideSuggest();
  try {
    await loadIndex();
  } catch {
    return;
  }
  const res = index.resolve(text);
  // Not an address or an intersection: a neighbourhood's name? (Danforth is a street and a
  // neighbourhood; with no house number or cross street, the neighbourhood is what was asked for.)
  if (res.status === "error" && ["street", "unknown"].includes(res.kind)) {
    const exact = await nbhdMatches(text, true), hits = exact.length ? exact : await nbhdMatches(text);
    // a street's name too ("yonge", "riverdale"): say how to find an address on it, and offer the neighbourhoods
    if (res.kind === "street" && hits.length && !exact.length) return renderNbhdChoices(hits, res.message);
    if (hits.length === 1) return goToNbhd(hits[0]);
    if (hits.length > 1) return renderNbhdChoices(hits);
  }
  if (res.status === "error") {
    setStatus(res.message, "error", res.hint ? `<p class="hint">${escapeHTML(res.hint)}</p>` : "");
  } else if (res.status === "choose") {
    renderChoices(res);
  } else {
    goTo(res.results[0], res.kind);
  }
}

// ---- neighbourhoods by name ------------------------------------------------------
// The City's 158 neighbourhoods, from the figures (each DA names its neighbourhood): the search
// goes to one by name, with its outline switched on where the boundary overlays are built.
let nbhdList = null; // [{ id, name }], by name
async function nbhds() {
  if (!nbhdList) {
    const c = (await figures.da.load()).files.common, seen = new Map();
    c.nbhd_id.forEach((id, k) => seen.set(id, c.nbhd[k]));
    nbhdList = [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return nbhdList;
}
async function nbhdMatches(text, exactOnly = false) { // exactOnly: a whole name only
  try {
    const [list, { matchNames }] = await Promise.all([nbhds(), import("./search.js")]);
    return matchNames(text, list.map((n) => n.name), 8, exactOnly).map((i) => list[i]);
  } catch {
    return []; // the figures didn't load: the address search's own message stands
  }
}
let daBoxes = null; // DAUID -> [w, s, e, n], both censuses' DAs
async function goToNbhd({ id, name }) {
  if (!map.getSource("da")) await new Promise((resolve) => map.once("load", resolve));
  const source = sourceOf(view);
  let ids;
  try {
    const c = (await figures[source].load()).files.common;
    ids = c.dauid.filter((_, k) => c.nbhd_id[k] === id);
  } catch {
    return setStatus("Could not load the neighbourhoods. Check your connection and try again.", "error");
  }
  daBoxes ??= new Map([...index.y2016.das, ...index.das].map(([dauid, w, s, e, n]) => [dauid, [w, s, e, n]]));
  const b = ids.map((d) => daBoxes.get(d)).filter(Boolean).reduce((a, d) => [Math.min(a[0], d[0]), Math.min(a[1], d[1]), Math.max(a[2], d[2]), Math.max(a[3], d[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  if (!Number.isFinite(b[0])) return setStatus(`${name} has no dissemination areas in the ${yearOf(view)} Census.`, "error");
  clearSelection();
  closeDetails();
  const outlined = !$("overlays").hidden && !!document.querySelector("input[name=overlay][value=nbhd]");
  if (outlined && overlay !== "nbhd") {
    overlay = "nbhd";
    document.querySelector("input[name=overlay][value=nbhd]").checked = true;
    applyOverlay();
  }
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: narrow.matches ? 30 : 70, duration: 900 });
  setStatus(`${name}: a City neighbourhood of ${ids.length} dissemination areas${outlined ? ", outlined on the map" : ""}. ${narrow.matches ? "Tap" : "Click"} one to see its figures.`);
}
function renderNbhdChoices(hits, street = null) {
  const items = hits.map((h, i) => `<li><button type="button" data-i="${i}">${escapeHTML(h.name)} <span>neighbourhood</span></button></li>`);
  setStatus(street ? `For an address: ${street[0].toLowerCase()}${street.slice(1)} Or pick a neighbourhood:` : `${hits.length} neighbourhoods match. Pick one:`, "info", `<ul class="choices">${items.join("")}</ul>`);
  statusBox.querySelectorAll("button[data-i]").forEach((btn) => btn.addEventListener("click", () => goToNbhd(hits[+btn.dataset.i])));
}

let active = -1;
function hideSuggest() {
  suggestBox.hidden = true;
  suggestBox.innerHTML = "";
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  active = -1;
}

async function showSuggest() {
  if (!index) return;
  const typed = input.value;
  let list = index.suggest(typed);
  // no address starts like this: a neighbourhood's name, once there are three letters of it
  if (!list.length && !/\d/.test(typed)) {
    list = (await nbhdMatches(typed)).map((n) => ({ text: n.name, label: n.name, detail: "neighbourhood" }));
    if (input.value !== typed) return; // more was typed meanwhile
  }
  if (!list.length) return hideSuggest();
  suggestBox.innerHTML = list.map((s, i) =>
    `<li role="option" id="sg-${i}" aria-selected="false" data-text="${escapeHTML(s.text)}">${escapeHTML(s.label)} <span>${escapeHTML(s.detail ?? "")}</span></li>`).join("");
  suggestBox.hidden = false;
  input.setAttribute("aria-expanded", "true");
  active = -1;
}

function pick(li) {
  input.value = li.dataset.text;
  runSearch(input.value);
}

// The landing page's address box hands its text over as #find=<text>.
// Without script there, its form sends ?find=<text> instead, which is taken off the address once read.
const find = (hashParams.get("find") ?? new URLSearchParams(location.search).get("find") ?? "").trim();
if (location.search) history.replaceState(null, "", location.pathname + location.hash);
if (find) {
  input.value = find;
  runSearch(find);
}

input.addEventListener("focus", () => {
  loadIndex().catch(() => {});
  if (!input.value && index) setStatus(HELP);
});
input.addEventListener("input", () => {
  clearTimeout(typing);
  typing = setTimeout(showSuggest, 120);
  if (!input.value) setStatus(index ? HELP : "");
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    hideSuggest();
    setStatus("");
    return;
  }
  const items = [...suggestBox.children];
  if (!items.length || !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
  if (e.key === "Enter") {
    if (active >= 0) {
      e.preventDefault();
      pick(items[active]);
    }
    return;
  }
  e.preventDefault();
  active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
  items.forEach((li, i) => {
    li.classList.toggle("active", i === active);
    li.setAttribute("aria-selected", String(i === active));
  });
  input.setAttribute("aria-activedescendant", items[active].id);
});
suggestBox.addEventListener("mousedown", (e) => {
  const li = e.target.closest("li");
  if (li) {
    e.preventDefault();
    pick(li);
  }
});
input.addEventListener("blur", () => setTimeout(() => {
  hideSuggest();
  // The help sits over the measure menu; it's only useful while typing.
  if (!input.value && statusBox.textContent.startsWith("Type a street")) setStatus("");
}, 150));
// MapLibre cancels touches on the map, so a tap there never blurs the search box
// (and its panel stays over the controls); do it here, and dismiss the panel.
canvas.addEventListener("pointerdown", () => {
  if (document.activeElement === input) input.blur();
  if (!statusBox.hidden) setStatus("");
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch(input.value);
});


// ---- snapshot ---------------------------------------------------------------
// Camera button -> drag a rectangle over the map (or take the whole view) ->
// preview with options -> copy to clipboard or download a PNG.

const CREDITS = [
  "Statistics Canada, Census Profile, 2021 Census (98-316-X2021001) and 2016 Census (98-316-X2016001); income years 2020 and 2015; 2021 DA correspondence file (92-156-X). Contains information licensed under the Open Government Licence – Canada.",
  "Neighbourhoods, wards, address points and intersections: City of Toronto Open Data, Open Government Licence – Toronto. Basemap: Protomaps, data © OpenStreetMap contributors.",
];

function snapshotDetails() {
  const p = current && propsOf(current.source, current.dauid);
  return p ? detailsModel(p, current.note) : null;
}

function snapshotLabel() {
  const p = current && propsOf(current.source, current.dauid);
  if (!p) return null;
  const what = view === "change" ? `${MEASURES[select.value].short}, change` : `${MEASURES[select.value].short}, ${refYear(select.value, view)}`;
  return {
    lngLat: current.lngLat,
    title: `DA ${p.dauid}`,
    lines: [p.nbhd2 ? `Mostly ${p.nbhd}` : p.nbhd, `${what}: ${tooltipText(p).split(" · ")[0]}`],
  };
}

const toast = document.createElement("div");
toast.className = "toast";
toast.setAttribute("role", "status");
toast.hidden = true;
document.body.append(toast);
let toastTimer;
// action: { label, run } adds a button (a retry) that runs it and puts the toast away.
function showToast(text, ms = 5000, action = null) {
  toast.textContent = text;
  if (action) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = action.label;
    b.addEventListener("click", () => { toast.hidden = true; action.run(); });
    toast.append(" ", b);
  }
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), ms);
}

// -- snip overlay

const mapWrap = document.querySelector(".map-wrap");
const snipLayer = document.createElement("div");
snipLayer.className = "snip";
snipLayer.hidden = true;
snipLayer.innerHTML = `
  <div class="snip-bar" role="toolbar" aria-label="Snapshot">
    <span>Drag to select an area</span>
    <button type="button" data-act="full">Whole view</button>
    <button type="button" data-act="cancel">Cancel</button>
  </div>
  <div class="snip-box" hidden><span class="snip-size"></span></div>`;
mapWrap.append(snipLayer);
const snipBox = snipLayer.querySelector(".snip-box");
const snipSize = snipLayer.querySelector(".snip-size");
const MIN_SNIP = 80;

function startSnip() {
  snipLayer.hidden = false;
  snipBox.hidden = true;
  mapWrap.classList.add("snipping");
  tooltip.hidden = true;
  hideSuggest();
  setStatus(""); // search messages sit over the snip toolbar
  snipLayer.querySelector("[data-act=full]").focus();
}

function endSnip() {
  snipLayer.hidden = true;
  mapWrap.classList.remove("snipping");
  // the overlay's buttons are gone: hand the focus back to the button that opened it
  document.querySelector(".snapshot-btn")?.focus({ preventScroll: true });
}

let drag = null;
snipLayer.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".snip-bar")) return;
  const b = snipLayer.getBoundingClientRect();
  drag = { x0: e.clientX - b.left, y0: e.clientY - b.top, b };
  snipLayer.setPointerCapture(e.pointerId);
  e.preventDefault();
});
snipLayer.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const x1 = Math.min(Math.max(e.clientX - drag.b.left, 0), drag.b.width);
  const y1 = Math.min(Math.max(e.clientY - drag.b.top, 0), drag.b.height);
  drag.r = { x: Math.min(drag.x0, x1), y: Math.min(drag.y0, y1), w: Math.abs(x1 - drag.x0), h: Math.abs(y1 - drag.y0) };
  Object.assign(snipBox.style, { left: `${drag.r.x}px`, top: `${drag.r.y}px`, width: `${drag.r.w}px`, height: `${drag.r.h}px` });
  snipBox.hidden = false;
  snipSize.textContent = `${Math.round(drag.r.w)} × ${Math.round(drag.r.h)}`;
});
snipLayer.addEventListener("pointerup", () => {
  const r = drag?.r;
  drag = null;
  if (!r) return;
  if (r.w < MIN_SNIP || r.h < MIN_SNIP) {
    snipBox.hidden = true;
    showToast(`Drag a larger area (at least ${MIN_SNIP} × ${MIN_SNIP} px).`, 3000);
    return;
  }
  endSnip();
  openPreview(r);
});
snipLayer.querySelector(".snip-bar").addEventListener("click", (e) => {
  const act = e.target.closest("button")?.dataset.act;
  if (act === "cancel") endSnip();
  if (act === "full") {
    endSnip();
    const c = map.getCanvas();
    openPreview({ x: 0, y: 0, w: c.clientWidth, h: c.clientHeight });
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !snipLayer.hidden) endSnip();
});

// -- preview dialog

const dlg = document.createElement("dialog");
dlg.className = "snap-dialog";
dlg.innerHTML = `
  <form method="dialog" class="snap-form">
    <div class="snap-head"><h2>Snapshot</h2><button value="close" aria-label="Close" class="snap-x">×</button></div>
    <div class="snap-preview"><img alt="Snapshot preview" /></div>
    <fieldset class="snap-opts">
      <legend class="visually-hidden">Include</legend>
      <label><input type="checkbox" name="title" checked /> Title</label>
      <label><input type="checkbox" name="legend" checked /> Legend</label>
      <label><input type="checkbox" name="details" checked /> DA figures</label>
      <label><input type="checkbox" name="label" checked /> Label selected DA</label>
      <label>Resolution <select name="scale"><option value="1">Screen</option><option value="2" selected>2× sharper</option></select></label>
    </fieldset>
    <p class="snap-info" aria-live="polite"></p>
    <div class="snap-actions">
      <button type="button" data-act="copy" class="primary">Copy image</button>
      <button type="button" data-act="download">Download PNG</button>
      <button type="button" data-act="again">New snip</button>
    </div>
  </form>`;
document.body.append(dlg);
const dlgImg = dlg.querySelector("img");
const dlgInfo = dlg.querySelector(".snap-info");
const opt = (n) => dlg.querySelector(`[name=${n}]`);
let snap = null; // { region, grabs: {scale: grab}, canvas, blob, url }

async function render() {
  const scale = +opt("scale").value;
  dlgInfo.textContent = "Rendering…";
  snap.grabs[scale] ??= await grabMap(map, scale, cfg().ratio);
  const hasDA = !!current;
  for (const n of ["details", "label"]) opt(n).disabled = !hasDA;
  const { canvas, labelHidden } = compose({
    grab: snap.grabs[scale],
    region: snap.region,
    project: (ll) => map.project(ll),
    include: { title: opt("title").checked, legend: opt("legend").checked, details: hasDA && opt("details").checked, label: hasDA && opt("label").checked },
    title: "Toronto income and housing by dissemination area",
    subtitle: legendModel().title,
    url: location.host,
    credits: CREDITS,
    legend: legendModel(),
    details: snapshotDetails(),
    label: snapshotLabel(),
    pin: marker ? marker.getLngLat().toArray() : null,
  });
  snap.canvas = canvas;
  snap.blob = toBlob(canvas);
  if (snap.url) URL.revokeObjectURL(snap.url);
  snap.url = URL.createObjectURL(await snap.blob);
  dlgImg.src = snap.url;
  const notes = [`${canvas.width} × ${canvas.height} px`];
  if (!hasDA) notes.push("Click a DA (or search) before snipping to outline, label and describe it.");
  if (labelHidden) notes.push("The selected DA's label point is outside this area. Snip around it to label it.");
  dlgInfo.textContent = notes.join(" · ");
}

async function openPreview(region) {
  snap = { region, grabs: {} };
  dlgImg.removeAttribute("src");
  dlg.showModal();
  try {
    await render();
  } catch {
    dlgInfo.textContent = "Could not create the image in this browser.";
  }
}

dlg.querySelector(".snap-opts").addEventListener("change", () => render().catch(() => {}));
dlg.addEventListener("close", () => {
  if (snap?.url) URL.revokeObjectURL(snap.url);
  snap = null;
});
dlg.querySelector(".snap-actions").addEventListener("click", async (e) => {
  const act = e.target.closest("button")?.dataset.act;
  if (!act || !snap?.blob) return;
  const name = `toronto-income-${view}-${current ? `DA${current.dauid}-` : ""}${select.value}.png`;
  if (act === "again") {
    dlg.close();
    startSnip();
  } else if (act === "download") {
    const a = document.createElement("a");
    a.href = snap.url;
    a.download = name;
    a.click();
  } else if (act === "copy") {
    try {
      // Pass the pending blob so the write starts within the click (user activation).
      await navigator.clipboard.write([new ClipboardItem({ "image/png": snap.blob })]);
      dlgInfo.textContent = "Copied to the clipboard. Paste it anywhere.";
    } catch {
      dlgInfo.textContent = "This browser did not allow copying images. Use Download PNG instead.";
    }
  }
});

class SnapshotControl {
  onAdd() {
    this.el = document.createElement("div");
    this.el.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "snapshot-btn";
    b.title = "Snapshot: drag to select an area";
    b.setAttribute("aria-label", "Take a snapshot of an area of the map");
    b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
    b.addEventListener("click", startSnip);
    this.el.append(b);
    return this.el;
  }
  onRemove() {
    this.el.remove();
  }
}
map.addControl(new SnapshotControl(), "top-right");
