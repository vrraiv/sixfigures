// Shared by the Insights pages (insights.js, schools.js, housing.js, prices.js): the tooltip,
// segmented controls, quantiles and correlations, the correlation colours, picking a
// neighbourhood, and the small bar-and-line charts and sparklines.
import { $, COLORS, DIVERGING, escapeHTML } from "./catalogue.js";

// ---- tooltip shared by every chart: any element with data-tip -----------------
// With a mouse the tip follows the pointer and goes when it leaves. A touch has no hover: a tap
// shows the tip at the finger and it stays until the next tap elsewhere or a scroll. From the
// keyboard, a control that carries a tip shows it above itself while it has the focus, and
// Escape puts it away. A control whose tap does something else (data-tip-touch="no": a list item
// that picks a measure and scrolls to its chart) shows its tip to a mouse and the keyboard only.
// A tip is written as text with <b>, <i>, <br> and plain <span>s; the names in it come from the
// data files. Whatever else arrives (a name with markup in it) is kept as its text only, and no
// attribute survives, so a tip can show things but never run or load anything.
const TIP_TAGS = new Set(["B", "I", "BR", "SPAN"]);
export function tipContent(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  const clean = (node) => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1) { c.remove(); continue; }
      clean(c);
      if (TIP_TAGS.has(c.tagName)) for (const a of [...c.attributes]) c.removeAttribute(a.name);
      else c.replaceWith(...c.childNodes);
    }
  };
  clean(t.content);
  return t.content;
}

export function initTip() {
  const tip = $("tip");
  let held = false; // shown by a touch
  watchScrollers();
  const place = (e) => {
    const pad = 12, w = tip.offsetWidth, h = tip.offsetHeight;
    const x = Math.max(8, Math.min(e.clientX + pad, innerWidth - w - 8)), y = e.clientY - h - pad < 8 ? e.clientY + pad : e.clientY - h - pad;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  const show = (t, e) => {
    tip.replaceChildren(tipContent(t.dataset.tip));
    tip.hidden = false;
    place(e);
  };
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (t && e.pointerType !== "touch") show(t, e);
  });
  document.addEventListener("pointermove", (e) => {
    if (!tip.hidden && !held) place(e);
  });
  document.addEventListener("pointerout", (e) => {
    if (!held && e.target.closest?.("[data-tip]") && !e.relatedTarget?.closest?.("[data-tip]")) tip.hidden = true;
  });
  document.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") { held = false; return; }
    const t = e.target.closest?.("[data-tip]:not([data-tip-touch=no])");
    held = !!t;
    if (t) show(t, e);
    else tip.hidden = true;
  });
  addEventListener("scroll", () => {
    if (held) { held = false; tip.hidden = true; }
  }, { passive: true });
  document.addEventListener("focusin", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (!t || !t.matches(":focus-visible")) return;
    const r = t.getBoundingClientRect();
    show(t, { clientX: r.left + r.width / 2, clientY: r.top });
  });
  document.addEventListener("focusout", (e) => {
    if (e.target.closest?.("[data-tip]") && !held) tip.hidden = true;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !tip.hidden) { held = false; tip.hidden = true; }
  });
}

// ---- tables wider than the page ---------------------------------------------------
// A table that scrolls sideways (or, in a tall list, down) inside its wrapper can be scrolled
// with the arrow keys only if the wrapper takes the focus. It does while it overflows, named
// after its section's heading, and not otherwise: no extra tab stop on a wide screen.
function watchScrollers() {
  if (!("ResizeObserver" in window)) return;
  const check = (el) => {
    const scrolls = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    if (scrolls === el.hasAttribute("tabindex")) return;
    if (!scrolls) return ["tabindex", "role", "aria-label"].forEach((a) => el.removeAttribute(a));
    const heading = el.closest("section, .sub, div:has(> h3)")?.querySelector("h2, h3")?.textContent.trim();
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", `${heading ? `${heading}: ` : ""}table, scrolls`);
  };
  const ro = new ResizeObserver((entries) => entries.forEach((e) => check(e.target.closest(".tbl-wrap"))));
  for (const el of document.querySelectorAll(".tbl-wrap")) {
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild); // the table grows when it is filled in
  }
}

// ---- segmented controls ---------------------------------------------------------
// Called again on every render: the buttons are rebuilt only when the choices change, so the one
// just pressed keeps the focus.
const segItems = new WeakMap();
export function seg(el, items, current, onPick) {
  const sig = JSON.stringify(items);
  if (segItems.get(el) !== sig || !el.firstElementChild) {
    el.innerHTML = items.map(([key, label]) => `<button type="button" data-k="${key}" aria-pressed="${key === current}">${label}</button>`).join("");
    segItems.set(el, sig);
  } else {
    for (const b of el.children) b.setAttribute("aria-pressed", String(b.dataset.k === String(current)));
  }
  el.onclick = (e) => {
    const b = e.target.closest("button");
    if (b) onPick(b.dataset.k);
  };
}

// ---- text on a coloured cell --------------------------------------------------------
const INK = "#1a1a19";
const channels = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (hex, to, t) => `#${channels(hex).map((c, k) => Math.round(c + (channels(to)[k] - c) * t).toString(16).padStart(2, "0")).join("")}`;
// Dark or white text on a fill ("#rrggbb"), whichever reads better.
export const inkOn = (fill) => (contrast(INK, fill) >= contrast("#ffffff", fill) ? INK : "#fff");
// The style of a table cell filled with a class colour: the fill and its text. A few mid-tones
// (the fourth blue, the second red) sit just under 4.5:1 against both inks; the cell's fill is
// then nudged toward the ink's opposite, a step too small to see beside the key, until it reads.
const cellStyles = new Map();
export function cellStyle(fill) {
  if (!cellStyles.has(fill)) {
    const ink = inkOn(fill), toward = ink === INK ? "#ffffff" : "#000000";
    let bg = fill;
    for (let t = 0.02; contrast(ink === INK ? INK : "#ffffff", bg) < 4.5 && t < 0.5; t += 0.02) bg = mix(fill, toward, t);
    cellStyles.set(fill, `background:${bg};color:${ink}`);
  }
  return cellStyles.get(fill);
}

export const quantile = (sorted, q) => {
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

// ---- correlations ------------------------------------------------------------------
export function ranks(xs) {
  const order = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let k = 0; k < order.length;) {
    let j = k;
    while (j + 1 < order.length && order[j + 1][0] === order[k][0]) j++;
    for (let q = k; q <= j; q++) r[order[q][1]] = (k + j) / 2 + 1;
    k = j + 1;
  }
  return r;
}
// Pearson correlation of the pairs where both are known; null under `min` pairs.
export function pearson(a, b, min = 30) {
  const idx = a.map((_, i) => i).filter((i) => a[i] != null && b[i] != null);
  if (idx.length < min) return null;
  const n = idx.length;
  const ma = idx.reduce((s, i) => s + a[i], 0) / n, mb = idx.reduce((s, i) => s + b[i], 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (const i of idx) {
    sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2;
  }
  return { r: sab / Math.sqrt(saa * sbb), n };
}
// Spearman rank correlation: Pearson on the ranks.
export function spearman(a, b) {
  const idx = a.map((_, i) => i).filter((i) => a[i] != null && b[i] != null);
  if (idx.length < 30) return null;
  return pearson(ranks(idx.map((i) => a[i])), ranks(idx.map((i) => b[i])));
}
// Seven classes on the site's diverging ramp: negative red, positive blue.
export const R_EDGES = [-0.6, -0.3, -0.1, 0.1, 0.3, 0.6];
export const rColor = (r) => DIVERGING[R_EDGES.filter((e) => r >= e).length];
export const fmtR = (r) => (r == null ? "—" : `${r < 0 ? "−" : ""}${Math.abs(r).toFixed(2)}`);

// ---- a neighbourhood picked from a list or the map ------------------------------
// Anything with data-nb (a neighbourhood's index) picks it: the page's map outlines it and
// the bar beneath shows its figures; a click on the map picks or clears. The map's paths
// carry data-i; call the returned mark() after each redraw.
// names: the neighbourhoods' names in the map's order. With them, a page that has no finder of
// its own (#find-nb) gets a menu of the names above the map: a small neighbourhood is hard to
// hit, and the map's shapes can't be reached from the keyboard at all.
export function initPick(fig, bar, get, set, extra = () => "", names = null) {
  let finder = null;
  if (names && !document.getElementById("find-nb")) {
    const order = names.map((n, i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0]));
    const row = Object.assign(document.createElement("div"), { className: "find-row" });
    row.innerHTML = `<select id="find-nb" class="inline-select" aria-label="Find a neighbourhood"><option value="">Find a neighbourhood…</option>${order.map(([n, i]) => `<option value="${i}">${escapeHTML(n)}</option>`).join("")}</select>`;
    (fig.closest(".map-wrap") ?? fig).before(row);
    finder = row.firstElementChild;
    finder.addEventListener("change", () => pick(finder.value === "" ? null : +finder.value, false));
  }
  const mark = () => {
    const i = get(), p = i == null ? null : fig.querySelector(`path[data-i="${i}"]`);
    if (finder) finder.value = i ?? "";
    fig.classList.toggle("has-pick", !!p);
    if (p) {
      p.classList.add("pick");
      p.parentNode.append(p); // drawn last, so its outline is on top
    }
    // a bar with data-empty keeps its place when nothing is picked and says how to pick
    bar.hidden = !p && !bar.dataset.empty;
    bar.classList.toggle("empty", !p);
    bar.innerHTML = p ? `<span></span>${extra(i)}<button type="button" class="nb-clear">Clear</button>` : escapeHTML(bar.dataset.empty ?? "");
    if (p) bar.firstElementChild.append(tipContent(p.dataset.tip.replaceAll("<br>", " · ")));
  };
  const pick = (i, scroll) => {
    fig.querySelector("path.pick")?.classList.remove("pick");
    set(i);
    mark();
    if (scroll && i != null) fig.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-nb]"), p = e.target.closest("path[data-i]");
    if (a) pick(+a.dataset.nb, a.matches("button, a"));
    else if (p && fig.contains(p)) pick(get() === +p.dataset.i ? null : +p.dataset.i, false);
    else if (e.target.closest(".nb-clear")) pick(null, false);
  });
  return mark;
}

// ---- small chart kit: bars and lines over years ----------------------------------------
// Marks live in a 0-100 SVG box stretched to the chart; labels and hover targets are
// HTML so they keep their size. series: [{name, color, values, neg?}]; bars stack.
function yTicks(lo, hi, fmt) {
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
  return { ticks, fmt };
}
// marks: [{ at, label }] draws a dated rule across the chart, `at` a fractional bar index (1.5:
// halfway through the second bar), with a short label at its top.
// `tipFmt` lets a chart show full numbers in tooltips and the table when its axis uses a short form.
const MON_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function chart({ labels, bars = [], lines = [], fmt, tipFmt = fmt, tipLabel = (l) => l, tipReverse = false, height = 170, zero = true, partialFrom = null, marks = [] }) {
  const n = labels.length;
  const sum = (vs) => vs.reduce((a, v) => a + (v ?? 0), 0);
  const stackTop = labels.map((_, k) => sum(bars.filter((s) => !s.neg).map((s) => s.values[k])));
  const stackBot = labels.map((_, k) => -sum(bars.filter((s) => s.neg).map((s) => s.values[k])));
  const lineVals = lines.flatMap((s) => s.values.filter((v) => v != null));
  const barVals = bars.length ? [...stackTop, ...stackBot] : [];
  let hi = Math.max(...barVals, ...lineVals), lo = Math.min(...barVals, ...lineVals);
  if (zero) { hi = Math.max(hi, 0); lo = Math.min(lo, 0); }
  else { const pad = (hi - lo) * 0.08; hi += pad; lo -= pad; }
  const { ticks } = yTicks(lo, hi);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1));
  const y = (v) => 100 - ((v - lo) / (hi - lo || 1)) * 100, bw = 100 / n, x = (k) => (k + 0.5) * bw;
  let svg = "", dots = "";
  labels.forEach((l, k) => {
    let up = 0, down = 0;
    for (const s of bars) {
      const v = s.values[k] ?? 0;
      if (!v) continue;
      const [a, b] = s.neg ? [-down, -(down += v)] : [up, (up += v)];
      svg += `<rect x="${(k * bw + bw * 0.12).toFixed(2)}" width="${(bw * 0.76).toFixed(2)}" y="${y(Math.max(a, b)).toFixed(2)}" height="${Math.abs(y(a) - y(b)).toFixed(2)}" fill="${s.color}"${partialFrom != null && k >= partialFrom ? ' opacity="0.45"' : ""}/>`;
    }
  });
  for (const s of lines) {
    const pts = s.values.map((v, k) => (v == null ? null : `${x(k).toFixed(2)},${y(v).toFixed(2)}`));
    const runs = [[]], runIdx = [[]];
    pts.forEach((p, k) => {
      if (p) { runs.at(-1).push(p); runIdx.at(-1).push(k); }
      else if (runs.at(-1).length) { runs.push([]); runIdx.push([]); }
    });
    const op = s.opacity != null ? ` stroke-opacity="${s.opacity}"` : "";
    svg += runs.filter((r) => r.length > 1).map((r) => `<polyline points="${r.join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 2}" vector-effect="non-scaling-stroke"${s.dash ? ' stroke-dasharray="4 3"' : ""}${op}/>`).join("");
    const dotKs = new Set(runIdx.filter((r) => r.length === 1).map((r) => r[0]));
    const lastK = s.values.findLastIndex((v) => v != null);
    if (s.endDot && lastK >= 0) dotKs.add(lastK);
    for (const k of dotKs) {
      dots += `<span class="ex-rdot" style="left:${x(k).toFixed(2)}%;bottom:${(100 - y(s.values[k])).toFixed(2)}%;background:${s.color}${s.opacity != null ? `;opacity:${s.opacity}` : ""}"></span>`;
    }
  }
  const tipSeries = tipReverse ? [...bars, ...[...lines].reverse()] : [...bars, ...lines];
  const tips = labels.map((l, k) => {
    const rows = tipSeries.filter((s) => s.values[k] != null).map((s) => `${s.name}: <b>${tipFmt(s.values[k])}</b>`).join("<br>");
    return `<span class="ch-hit" style="left:${k * bw}%;width:${bw}%" data-tip="${escapeHTML(`${tipLabel(l, k)}<br>${rows}`)}"></span>`;
  }).join("");
  const yt = ticks.map((v) => `<span class="sc-ytick" style="bottom:${100 - y(v)}%">${fmt(v)}</span><span class="sc-gy" style="bottom:${100 - y(v)}%"></span>`).join("");
  const every = Math.ceil(n / (String(labels[0]).length > 4 ? 5 : 8)); // month labels are wider
  // every `every`th label, and the last, unless it would crowd the one before
  const xt = labels.map((l, k) => ((k % every === 0 && n - 1 - k >= every * 0.9) || k === n - 1 ? `<span style="left:${x(k)}%">${l}</span>` : "")).join("");
  const zeroLine = (lo < 0 ? `<span class="ch-zero" style="bottom:${100 - y(0)}%"></span>` : "")
    // labels stacked, and to the left of their rule in the right half of the chart
    // in a band above the plot, one row each, left of their rule in the chart's right half
    + marks.map((m, k) => `<span class="ch-mark" style="left:${(m.at / n) * 100}%;top:${-13 * (marks.length - k)}px"><em style="${m.at / n > 0.5 ? "right:3px" : "left:3px"}">${escapeHTML(m.label)}</em></span>`).join("");
  // The marks give their figures on hover or a tap; the same figures as a table, for a keyboard,
  // a screen reader, or anyone who wants the numbers: closed until asked for.
  const table = `<details class="ch-data"><summary>Figures as a table</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th class="txt"></th>${tipSeries.map((s) => `<th>${s.name}</th>`).join("")}</tr></thead>
    <tbody>${labels.map((l, k) => `<tr><th>${tipLabel(l, k)}</th>${tipSeries.map((s) => `<td>${s.values[k] == null ? "—" : tipFmt(s.values[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  return `<div class="ch-box" style="height:${height}px${marks.length ? `;margin-top:${13 * marks.length + 6}px` : ""}">${yt}${zeroLine}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${svg}</svg>${dots}${tips}</div><div class="ch-xticks">${xt}</div>${table}`;
}
export const key = (items) => `<ul class="year-key">${items.map(([name, color, kind, opts]) => {
  if (!opts) return `<li><span class="${kind === "line" ? "key-line" : "key-sq"}" style="background:${color}"></span>${name}</li>`;
  const { width = 2, dash = false, opacity = 1, dot = false } = opts;
  const x2 = dot ? 17 : 22;
  return `<li><svg class="key-swatch" width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><line x1="0" y1="6" x2="${x2}" y2="6" stroke="${color}" stroke-width="${width}"${dash ? ' stroke-dasharray="4 3"' : ""}${opacity < 1 ? ` stroke-opacity="${opacity}"` : ""}/>${dot ? `<circle cx="17" cy="6" r="4" fill="${color}" style="stroke:var(--surface);stroke-width:2"/>` : ""}</svg>${name}</li>`;
}).join("")}</ul>`;

// Stack a monthly ("YYYY-MM") series onto one Jan–Dec axis, one line per calendar year:
// older years are more faded and dashed; the latest year with data stands out solid on top.
export function yearLines(months, vals, { accent = "#c2410c", recentColor = COLORS[5], midColor = COLORS[4], oldColor = "#75756f" } = {}) {
  const byMonth = new Map();
  for (let k = 0; k < months.length; k++) if (vals[k] != null) byMonth.set(months[k], vals[k]);
  const years = [...new Set([...byMonth.keys()].map((m) => +m.slice(0, 4)))].sort((a, b) => a - b);
  const current = years.at(-1) ?? null, prev = years.at(-2) ?? null;
  const ofYear = (y) => Array.from({ length: 12 }, (_, m) => byMonth.get(`${y}-${String(m + 1).padStart(2, "0")}`) ?? null);
  const older = years.slice(0, -1), earlier = older.slice(0, -1);
  const recentCut = Math.max(0, earlier.length - 3);
  const lines = years.map((y) => {
    const values = ofYear(y);
    if (y === current) return { name: String(y), year: y, values, color: accent, width: 2.5, opacity: 1, dash: false, endDot: true };
    if (y === prev) return { name: String(y), year: y, values, color: recentColor, width: 2, opacity: 0.85, dash: true };
    const eIdx = earlier.indexOf(y);
    const u = earlier.length > 1 ? eIdx / (earlier.length - 1) : 1;
    const isRecent = eIdx >= recentCut;
    const opacity = +(0.35 + 0.37 * u).toFixed(2);
    return {
      name: String(y), year: y, values,
      color: isRecent ? midColor : oldColor,
      width: 2,
      opacity,
      dash: true,
    };
  });
  const curVals = lines.at(-1)?.values ?? [];
  const haveMonths = curVals.map((v, m) => (v != null ? m : -1)).filter((m) => m >= 0);
  const lastMonth = haveMonths.at(-1) ?? -1;
  const partial = haveMonths.length > 0 && haveMonths.length < 12;
  const curSum = haveMonths.reduce((a, m) => a + curVals[m], 0);
  const prevVals = prev != null ? ofYear(prev) : null;
  const prevSame = prevVals && haveMonths.length && haveMonths.every((m) => prevVals[m] != null)
    ? haveMonths.reduce((a, m) => a + prevVals[m], 0) : null;

  const byYear = new Map(lines.map((l) => [l.year, l]));
  const meanOpacity = (ys) => +(ys.reduce((a, y) => a + byYear.get(y).opacity, 0) / ys.length).toFixed(2);
  const span = (ys) => (ys.length === 1 ? String(ys[0]) : `${ys[0]}–${ys.at(-1)}`);
  const oldSlice = earlier.slice(0, recentCut), midSlice = earlier.slice(recentCut);
  const curShort = partial
    ? (haveMonths.length === 1 ? `${current} (${MON_SHORT[lastMonth]})` : `${current} (${MON_SHORT[haveMonths[0]]}–${MON_SHORT[lastMonth]})`)
    : String(current);
  const keyItems = [
    ...(current != null ? [[escapeHTML(curShort), accent, "line", { width: 2.5, opacity: 1, dot: true }]] : []),
    ...(prev != null ? [[String(prev), recentColor, "line", { dash: true, opacity: byYear.get(prev).opacity }]] : []),
    ...(midSlice.length ? [[span(midSlice), midColor, "line", { dash: true, opacity: meanOpacity(midSlice) }]] : []),
    ...(oldSlice.length ? [[span(oldSlice), oldColor, "line", { dash: true, opacity: meanOpacity(oldSlice) }]] : []),
  ];
  return { years, current, prev, lines, keyItems, haveMonths, lastMonth, partial, curSum, prevSame };
}

// A sparkline: the series' line and its last point.
export function spark(vals, labels) {
  const W = 120, H = 34, px = 6, py = 6, vs = vals.filter((v) => v != null);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const x = (k) => px + (k * (W - 2 * px)) / (vals.length - 1), y = (v) => H - py - ((v - lo) / span) * (H - 2 * py);
  const pts = vals.map((v, k) => (v == null ? "" : `${x(k).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(" ");
  const k = vals.length - 1;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${COLORS[2]}" stroke-width="2" stroke-linejoin="round"/>`
    + `<circle cx="${x(k)}" cy="${y(vals[k])}" r="4" fill="${COLORS[4]}" stroke="#fcfcfb" stroke-width="2"/></svg>`;
}
