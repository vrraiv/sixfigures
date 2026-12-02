// node --test web/src/charts.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chart, lineKey, yearLines } from "./charts.js";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtN = (v) => Math.round(v).toLocaleString("en-CA");
const fmtBig = (v) => (Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(v >= 1e5 ? 0 : 1)}k` : fmtN(v));

test("yearLines stacks Bike Share trips Jan–Dec with faded dashed older years and standout latest year", () => {
  const { bike } = JSON.parse(readFileSync(new URL("../public/transport.json", import.meta.url), "utf8"));
  const ys = yearLines(bike.months, bike.trips);
  assert.ok(ys.years.length >= 10);
  assert.equal(ys.current, +bike.months.at(-1).slice(0, 4));
  assert.equal(ys.prev, ys.current - 1);

  // Older years are dashed and monotonically less faded as they approach the current year; current year is solid on top.
  for (let i = 0; i < ys.lines.length - 1; i++) {
    assert.ok(ys.lines[i].dash, `${ys.lines[i].name} should be dashed`);
    assert.ok(ys.lines[i].opacity > 0 && ys.lines[i].opacity < 1);
    if (i > 0) assert.ok(ys.lines[i].opacity >= ys.lines[i - 1].opacity, "opacity rises from oldest to newest prior year");
  }
  const cur = ys.lines.at(-1);
  assert.equal(cur.year, ys.current);
  assert.equal(cur.dash, false);
  assert.equal(cur.opacity, 1);
  assert.equal(cur.endDot, true);

  const html = chart({ labels: MON, fmt: fmtBig, tipFmt: fmtN, tipLabel: (_, k) => LONG[k], tipReverse: true, lines: ys.lines }) + lineKey(ys.keyItems);
  assert.ok(html.includes('class="ch-dot"'), "latest year has an endpoint dot");
  assert.ok(html.includes(`January&lt;br&gt;${ys.current}: &lt;b&gt;`), "tooltip puts latest year first");
});

test("yearLines handles year rollover: full December, single-month January, trailing nulls, and many years", () => {
  const baseMonths = [], baseTrips = [];
  for (let y = 2017; y <= 2026; y++) {
    for (let m = 1; m <= 12; m++) {
      baseMonths.push(`${y}-${String(m).padStart(2, "0")}`);
      baseTrips.push((y - 2016) * 50000 + m * 1000);
    }
  }

  // 1. Complete 12-month latest year (e.g. January 2027 before 2027-01 data exists, plus a trailing null guard)
  const full = yearLines([...baseMonths, "2027-01"], [...baseTrips, null]);
  assert.equal(full.current, 2026, "data-driven latest year ignores calendar clock and null months");
  assert.equal(full.partial, false);
  assert.equal(full.keyItems[0].name, "2026");

  // 2. Single-month new year (e.g. February 2027 when 2027-01 first lands)
  const jan = yearLines([...baseMonths, "2027-01"], [...baseTrips, 180000]);
  assert.equal(jan.current, 2027);
  assert.equal(jan.prev, 2026);
  assert.equal(jan.partial, true);
  assert.deepEqual(jan.haveMonths, [0]);
  assert.equal(jan.keyItems[0].name, "2027 (Jan)");
  assert.equal(jan.curSum, 180000);
  assert.equal(jan.prevSame, 10 * 50000 + 1000);
  const janHtml = chart({ labels: MON, fmt: fmtBig, tipFmt: fmtN, lines: jan.lines });
  // 10 full years -> 10 polylines; 1-month 2027 -> rendered as a single visible .ch-dot (not duplicated, not invisible)
  assert.equal((janHtml.match(/<polyline /g) ?? []).length, 10);
  assert.equal((janHtml.match(/class="ch-dot"/g) ?? []).length, 1);

  // 3. Future growth to 15 years and minimal 1- or 2-year inputs
  for (let y = 2027; y <= 2031; y++) {
    for (let m = 1; m <= (y === 2031 ? 6 : 12); m++) {
      baseMonths.push(`${y}-${String(m).padStart(2, "0")}`);
      baseTrips.push((y - 2016) * 50000 + m * 1000);
    }
  }
  const future = yearLines(baseMonths, baseTrips);
  assert.equal(future.current, 2031);
  assert.equal(future.keyItems[0].name, "2031 (Jan–Jun)");
  assert.equal(future.keyItems.length, 4);

  const oneYear = yearLines(["2026-01", "2026-02"], [100, 200]);
  assert.equal(oneYear.current, 2026);
  assert.equal(oneYear.prev, null);
  assert.equal(oneYear.keyItems.length, 1);
});
