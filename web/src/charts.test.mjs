// node --test web/src/charts.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.window = { matchMedia: () => ({ matches: false }) };
const { chart, key, yearLines } = await import("./charts.js");

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtN = (v) => Math.round(v).toLocaleString("en-CA");
const fmtBig = (v) => (Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(v >= 1e5 ? 0 : 1)}k` : fmtN(v));

function synthSeries(fromYear, toYear, lastMonthOfEnd = 12) {
  const months = [], trips = [];
  for (let y = fromYear; y <= toYear; y++) {
    const endM = y === toYear ? lastMonthOfEnd : 12;
    for (let m = 1; m <= endM; m++) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
      const season = [1, 1, 2, 4, 7, 9, 10, 10, 9, 7, 4, 2][m - 1];
      trips.push((y - fromYear + 1) * 12000 * season + m * 100);
    }
  }
  return { months, trips };
}

test("yearLines stacks monthly trips Jan–Dec with house styles, >=0.35 opacity, and matching tooltip/table order", () => {
  const { months, trips } = synthSeries(2017, 2026, 9);
  const ys = yearLines(months, trips);
  assert.equal(ys.years.length, 10);
  assert.equal(ys.current, 2026);
  assert.equal(ys.prev, 2025);

  // Older years use 2px width, `dash: true` (4 3), and opacity rising from >=0.35; current year is solid 2.5px on top.
  for (let i = 0; i < ys.lines.length - 1; i++) {
    assert.equal(ys.lines[i].width, 2);
    assert.equal(ys.lines[i].dash, true);
    assert.ok(ys.lines[i].opacity >= 0.35 && ys.lines[i].opacity < 1);
    if (i > 0) assert.ok(ys.lines[i].opacity >= ys.lines[i - 1].opacity, "opacity rises from oldest to newest prior year");
  }
  const cur = ys.lines.at(-1);
  assert.equal(cur.year, 2026);
  assert.equal(cur.width, 2.5);
  assert.equal(cur.dash, false);
  assert.equal(cur.opacity, 1);
  assert.equal(cur.endDot, true);

  // Legend opacities come directly from `lines`.
  assert.equal(ys.keyItems[0][0], "2026 (Jan–Sep)");
  assert.equal(ys.keyItems[1][3].opacity, 0.85);
  assert.equal(ys.keyItems[2][0], "2022–2024");
  assert.equal(ys.keyItems[3][0], "2017–2021");

  const html = chart({ labels: MON, fmt: fmtBig, tipFmt: fmtN, tipLabel: (_, k) => LONG[k], tipReverse: true, lines: ys.lines }) + key(ys.keyItems);
  assert.ok(html.includes('class="ex-rdot"'), "latest year uses .ex-rdot endpoint dot");
  assert.ok(html.includes("January&lt;br&gt;2026: &lt;b&gt;"), "tooltip puts latest year first");
  assert.ok(html.includes('<th class="txt"></th><th>2026</th><th>2025</th>'), "table columns match tipReverse order");
  assert.ok(html.includes('class="key-swatch"'), "key renders SVG swatches when line options are passed");
});

test("yearLines handles year rollover: full December, single-month January, trailing nulls, and many years", () => {
  const { months: baseMonths, trips: baseTrips } = synthSeries(2017, 2026, 12);

  // 1. Complete 12-month latest year (e.g. January 2027 before 2027-01 data exists, plus a trailing null guard)
  const full = yearLines([...baseMonths, "2027-01"], [...baseTrips, null]);
  assert.equal(full.current, 2026, "data-driven latest year ignores calendar clock and null months");
  assert.equal(full.partial, false);
  assert.equal(full.keyItems[0][0], "2026");

  // 2. Single-month new year (e.g. February 2027 when 2027-01 first lands)
  const jan = yearLines([...baseMonths, "2027-01"], [...baseTrips, 180000]);
  assert.equal(jan.current, 2027);
  assert.equal(jan.prev, 2026);
  assert.equal(jan.partial, true);
  assert.deepEqual(jan.haveMonths, [0]);
  assert.equal(jan.keyItems[0][0], "2027 (Jan)");
  assert.equal(jan.curSum, 180000);
  assert.equal(jan.prevSame, 10 * 12000 + 100);
  const janHtml = chart({ labels: MON, fmt: fmtBig, tipFmt: fmtN, lines: jan.lines });
  // 10 full years -> 10 polylines; 1-month 2027 -> rendered as a single visible .ex-rdot (not duplicated, not invisible)
  assert.equal((janHtml.match(/<polyline /g) ?? []).length, 10);
  assert.equal((janHtml.match(/class="ex-rdot"/g) ?? []).length, 1);

  // 3. Future growth to 15 years and minimal 1-year input
  const { months: futureM, trips: futureT } = synthSeries(2017, 2031, 6);
  const future = yearLines(futureM, futureT);
  assert.equal(future.current, 2031);
  assert.equal(future.keyItems[0][0], "2031 (Jan–Jun)");
  assert.equal(future.keyItems.length, 4);

  const oneYear = yearLines(["2026-01", "2026-02"], [100, 200]);
  assert.equal(oneYear.current, 2026);
  assert.equal(oneYear.prev, null);
  assert.equal(oneYear.keyItems.length, 1);
});
