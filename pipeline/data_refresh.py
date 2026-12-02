"""Refresh the site's data from its scripted sources, and rebuild only what changed.

    python pipeline/data_refresh.py prices rentals trees            # the quarterly run
    python pipeline/data_refresh.py prices rentals trees safety housing   # March: the year's too
    python pipeline/data_refresh.py transport multiplex             # the monthly run
    python pipeline/data_refresh.py housing --report report.md

The scheduled GitHub Actions workflow (.github/workflows/data-refresh.yml) runs this
and opens a pull request with what it changed; `make refresh-quarterly`,
`make refresh-safety`, `make refresh-housing` and `make refresh-multiplex` run it by hand. docs/data-catalogue.md
has the schedule.

The parts (each downloads its inputs, then rebuilds its committed outputs):

  prices   TRREB's community reports for quarters after the last in
           pipeline/trreb/community.csv (download.py --trreb, trreb.py --new)
  rentals  any newer Inside Airbnb scrape, the City's short-term rental
           registrations, address points and wards (download.py --insideairbnb;
           rentals.py)
  safety   the five police and collision files (crime.py)
  housing  building permits, the City's four housing files, CMHC and the StatCan
           series (permits.py, city_layers.py, cmhc.py, series.py). It also needs
           three Statistics Canada files that only download by hand, which the
           repository's `pipeline-inputs` release holds (download.py --inputs;
           scripts/publish-inputs.sh uploads them). Without that release the part is
           skipped, and the others still run.

  multiplex  the City's building permits (cleared since 2017, active) and address
           points: houseplexes of 3 to 6 units applied for, to the last whole
           month (multiplex.py), and from that list the homes proposed for the
           Sixplex and Fourplex zoning experiments (sixplex.py, fourplex.py).
           Monthly, on the 18th, with transport

  trees    the City's street-tree inventory, updated a few times a year (trees.py
           --street-trees: the street-tree figures alone, leaving canopy and heat as
           they are), and its tree points from aerial LiDAR, replaced quarterly
           (tree_points.py; one extraction dated 2021 so far, so nothing new until the
           City issues another). Canopy and the Landsat summers stay manual
  transport  Bike Share's trips for the current year, last year's through April (whose
           final months arrive 6 to 10 weeks into the new year), and any earlier year
           still missing a month in city_month.csv; plus the ride-hail summary, the subway
           delay file, the bicycle counters and the TTC's schedule (bikeshare.py for those
           years, transport.py, ttc.py: a new schedule period adds a period to
           pipeline/ttc/service.csv)

A part counts as changed when its data does (each part's "data" below), not just its
manifest's retrieval dates: an unchanged part is put back as it was, so a run with
nothing new leaves no diff. For rentals that means a new scrape. The pages that read
a changed part are then rebuilt, in order (price_insights.py, housing_insights.py,
safety_insights.py, trees_insights.py, transport_insights.py, sixplex_insights.py), and after
them the two explorers (explorer_data.py, affinity.py). The kinds of neighbourhood are locked
(pipeline/kinds/), so this never regroups or renames them.

The City's files a part reads are fetched fresh once per run ("toronto"), or only if
missing for files that never change ("toronto_once").

--report writes a Markdown summary: what is new in each part, the pages rebuilt,
anything to check before merging, and the files changed. In GitHub Actions it also
sets the step outputs `changed` (true or false) and `title`.

Schools, canopy and heat, search and the census stay manual: they need EQAO's results (which
only download by hand) or a decision per edition, or are a project (the census).
"""
import argparse
import datetime as dt
import io
import json
import os
import subprocess
import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent
PY = sys.executable

# Bike Share's file for a year is finished early in the next: read last year's through April,
# and keep reading any prior year that doesn't yet have all 12 months in city_month.csv so a
# late or never-published month in an earlier year is never overlooked when a new year starts.
def bike_years(today: dt.date, city_month: Path = HERE / "bikeshare" / "city_month.csv") -> list[int]:
    years = {today.year}
    if today.month <= 4:
        years.add(today.year - 1)
    if city_month.exists():
        months = set(pd.read_csv(city_month, usecols=["month"]).month)
        if months:
            first_y = int(min(months)[:4])
            for y in range(first_y, today.year):
                if sum(f"{y}-{m:02d}" in months for m in range(1, 13)) < 12:
                    years.add(y)
    return sorted(y for y in years if y >= 2017)


_TODAY = dt.date.today()
BIKE_YEARS = bike_years(_TODAY)

PARTS = {
    "prices": {
        "label": "Sale prices (TRREB)",
        "fetch": [["download.py", "--trreb"]],
        "build": [["trreb.py", "--new"]],
        "dirs": ["pipeline/trreb"],
        "data": ["pipeline/trreb/community.csv"],
        "pages": ["price_insights.py", "safety_insights.py", "trees_insights.py"],
    },
    "rentals": {
        "label": "Short-term rentals (Inside Airbnb, City registrations)",
        "toronto": ["toronto_address_points_4326.csv", "toronto_wards_4326.geojson", "toronto_str_registrations.csv"],
        "fetch": [["download.py", "--insideairbnb"]],
        "build": [["rentals.py"]],
        "dirs": ["pipeline/rentals"],
        # A new scrape. by_nbhd.csv also moves with the City's registry every day (its licence_*
        # columns match listings against it), but the pages don't use those: they wait for the
        # next scrape, so a run without one makes no pull request.
        "data": ["pipeline/rentals/snapshots.json"],
        "pages": ["safety_insights.py", "trees_insights.py"],
    },
    "safety": {
        "label": "Safety (police, KSI collisions)",
        "toronto": ["toronto_neighbourhood_crime_rates_4326.csv", "toronto_community_safety_indicators.csv",
                    "toronto_shootings_4326.csv", "toronto_homicides_4326.csv", "toronto_ksi_4326.csv"],
        "build": [["crime.py"]],
        "dirs": ["pipeline/crime"],
        "data": ["pipeline/crime/by_nbhd.csv", "pipeline/crime/rates.csv", "pipeline/crime/population.csv"],
        "pages": ["safety_insights.py", "trees_insights.py"],
    },
    "housing": {
        "label": "Housing (City permits and housing files, CMHC, StatCan series)",
        "requires": ["download.py", "--inputs"],
        "toronto": ["toronto_permits_cleared_2017.csv", "toronto_permits_active.csv",
                    "toronto_apartment_buildings.csv", "toronto_rental_demolition.csv",
                    "toronto_development_applications.csv", "toronto_affordable_pipeline_4326.csv",
                    "toronto_address_points_4326.csv"],
        "toronto_once": ["toronto_permits_cleared_2000_2016.csv"],  # closed: never changes
        "fetch": [["download.py", "--cmhc"]],
        "build": [["permits.py"], ["city_layers.py"], ["cmhc.py"], ["series.py"]],
        "dirs": ["pipeline/permits", "pipeline/city", "pipeline/cmhc", "pipeline/series"],
        "data": ["pipeline/permits/by_nbhd.csv", "pipeline/city/*.csv", "pipeline/cmhc/*.csv", "pipeline/series/*.csv"],
        "pages": ["housing_insights.py"],
    },
    "multiplex": {
        "label": "Multiplexes (houseplexes on building permits)",
        "toronto": ["toronto_permits_cleared_2017.csv", "toronto_permits_active.csv", "toronto_address_points_4326.csv"],
        # sixplex.py and fourplex.py: the closed permit file, the wards' outlines and Zoning By-law 569-2013
        "toronto_once": ["toronto_permits_cleared_2000_2016.csv", "toronto_wards_4326.geojson", "toronto_zoning_4326.gpkg"],
        # sixplex.py and fourplex.py read multiplex.py's list for the two zoning experiments
        "build": [["multiplex.py"], ["sixplex.py"], ["fourplex.py", "--refresh"]],
        "dirs": ["pipeline/multiplex", "pipeline/sixplex", "pipeline/fourplex"],
        # a new month of applications, or a project revised or given a permit since the last run
        "data": ["pipeline/multiplex/projects.csv", "pipeline/sixplex/by_ward_month.csv",
                 "pipeline/fourplex/by_zone_month.csv", "pipeline/fourplex/by_nbhd_month.csv"],
        "pages": ["housing_insights.py", "sixplex_insights.py", "fourplex_insights.py"],
    },
    "trees": {
        "label": "Trees (the City's street-tree inventory and tree points)",
        "toronto": ["toronto_street_trees_4326.csv", "toronto_topo_trees.zip"],
        "build": [["trees.py", "--street-trees"], ["tree_points.py"]],
        "dirs": ["pipeline/trees", "pipeline/treepoints"],
        "data": ["pipeline/trees/by_nbhd.csv", "pipeline/trees/by_da.csv", "pipeline/trees/species_city.csv",
                 "pipeline/trees/species_by_nbhd.csv", "pipeline/trees/diversity_by_nbhd.csv",
                 "pipeline/treepoints/by_nbhd.csv", "pipeline/treepoints/city.csv"],
        "pages": ["trees_insights.py"],
    },
    "transport": {
        "label": "Getting around (Bike Share, ride-hail, subway delays, bicycle counters)",
        "toronto": [*(f"toronto_bikeshare_{y}.zip" for y in BIKE_YEARS), "toronto_ptc_summary.csv", "toronto_subway_delays_2025.csv",
                    "toronto_bicycle_counters_daily.csv", "toronto_bicycle_counters_locations.csv", "toronto_ttc_gtfs.zip"],
        # the closed years of subway delays, and the intersections removed stations are placed by
        "toronto_once": ["toronto_subway_delays_2014_2017a.xlsx", "toronto_subway_delays_2017b.xlsx",
                         *(f"toronto_subway_delays_{y}.xlsx" for y in range(2018, 2025)), "toronto_intersections_4326.csv"],
        "build": [["bikeshare.py", *map(str, BIKE_YEARS)], ["transport.py"], ["ttc.py"]],
        "dirs": ["pipeline/bikeshare", "pipeline/transport", "pipeline/ttc"],
        "data": ["pipeline/bikeshare/city_month.csv", "pipeline/bikeshare/station_month.csv", "pipeline/transport/*.csv",
                 "pipeline/ttc/service.csv", "pipeline/ttc/cause_month.csv"],
        "pages": ["transport_insights.py"],
    },
}
PAGE_ORDER = ["price_insights.py", "housing_insights.py", "safety_insights.py", "trees_insights.py", "transport_insights.py",
              "sixplex_insights.py", "fourplex_insights.py"]
EXPLORERS = ["explorer_data.py", "affinity.py"]
# every run: the neighbourhood outlines the page scripts draw (school_insights.paths)
COMMON_ONCE = ["toronto_neighbourhoods_4326.geojson"]
SETUP = "the `pipeline-inputs` release isn't set up: see docs/data-catalogue.md, \"One-time setup\""


def run(script: list[str], check: bool = True) -> tuple[bool, str]:
    """Run a pipeline script, echoing its output; stop the refresh if it fails (unless not check)."""
    print(f"\n$ python pipeline/{' '.join(script)}", flush=True)
    p = subprocess.run([PY, str(HERE / script[0]), *script[1:]], cwd=ROOT, text=True,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    print(p.stdout, end="", flush=True)
    if p.returncode and check:
        sys.exit(f"pipeline/{script[0]} failed (exit {p.returncode})")
    return p.returncode == 0, p.stdout


def git(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=True, check=check)


def changed(paths: list[str]) -> bool:
    """Whether any of these committed files (or pathspecs) differs from HEAD."""
    return git("diff", "--quiet", "HEAD", "--", *paths, check=False).returncode != 0


def at_head(path: str) -> str | None:
    p = git("show", f"HEAD:{path}", check=False)
    return p.stdout if p.returncode == 0 else None


def now(path: str) -> str | None:
    p = ROOT / path
    return p.read_text() if p.exists() else None


# ---- what is new in each part, for the report ------------------------------------------------------------
def news_prices(text: str | None) -> str:
    if not text:
        return "none"
    d = pd.read_csv(io.StringIO(text))
    y = d.year.max()
    return f"{d.year.min()} to {y} Q{d[d.year == y].q.max()}"


def news_rentals(text: str | None) -> str:
    s = json.loads(text)["snapshots"] if text else []
    return f"{len(s)} scrapes, the latest {s[-1]}" if s else "none"


def news_safety(text: str | None) -> str:
    if not text:
        return "none"
    m = json.loads(text)
    last = min(c["years_complete"][1] for c in m["categories"].values())
    got = max(f["retrieved"] for f in m["files"].values())
    return f"complete years to {last}, retrieved {got}"


def news_housing(read) -> str:
    permits, starts, rms = read("pipeline/permits/manifest.json"), read("pipeline/cmhc/starts_monthly.csv"), read("pipeline/cmhc/rms_city.csv")
    if not (permits and starts and rms):
        return "none"
    month = pd.read_csv(io.StringIO(starts)).month.iloc[-1]
    year = pd.read_csv(io.StringIO(rms)).year.max()
    return f"permits retrieved {json.loads(permits)['retrieved']}, starts to {month}, rental survey to October {year}"


def news_multiplex(read) -> str:
    m = read("pipeline/multiplex/manifest.json")
    if not m:
        return "none"
    m = json.loads(m)
    return f"applications to {m['last_month']}: {m['by_size'].get('3-4', 0):,} of 3-4 units, {m['by_size'].get('5-6', 0):,} of 5-6"


def news_transport(read) -> str:
    bike, ride, sub = read("pipeline/bikeshare/city_month.csv"), read("pipeline/transport/ridehail_month.csv"), read("pipeline/transport/subway_month.csv")
    if not (bike and ride and sub):
        return "none"
    last = lambda text: pd.read_csv(io.StringIO(text)).month.max()  # noqa: E731
    feeds = read("pipeline/ttc/service.csv")
    periods = sorted(pd.read_csv(io.StringIO(feeds), dtype={"feed": str}).feed.unique()) if feeds else []
    return (f"Bike Share to {last(bike)}, ride-hail to {last(ride)}, subway delays to {last(sub)}"
            + (f", TTC schedule from {periods[-1]} ({len(periods)} period{'s' if len(periods) > 1 else ''})" if periods else ""))


def news_trees(read) -> str:
    street, air = read("pipeline/trees/manifest.json"), read("pipeline/treepoints/manifest.json")
    if not (street and air):
        return "none"
    s, m = json.loads(street)["checks"]["street_trees"], json.loads(air)
    return f"{s['rows']:,} street trees; {m['points']:,} tree points dated {', '.join(sorted(m['points_dated']))}"


NEWS = {
    "prices": lambda read: news_prices(read("pipeline/trreb/community.csv")),
    "rentals": lambda read: news_rentals(read("pipeline/rentals/snapshots.json")),
    "safety": lambda read: news_safety(read("pipeline/crime/manifest.json")),
    "housing": news_housing,
    "multiplex": news_multiplex,
    "transport": news_transport,
    "trees": news_trees,
}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("parts", nargs="+", choices=list(PARTS), help="what to refresh")
    ap.add_argument("--report", type=Path, help="write a Markdown summary here")
    args = ap.parse_args()
    parts = list(dict.fromkeys(args.parts))
    dirs = [d for p in parts for d in PARTS[p]["dirs"]]
    if git("status", "--porcelain", "--", *dirs, "web/public").stdout.strip():
        sys.exit("pipeline/ or web/public has uncommitted changes in what this refresh writes: commit or stash them first")

    # a part whose hand-downloaded inputs aren't there is skipped; the others go on
    skipped = {}
    for name in parts:
        if "requires" in PARTS[name] and not run(PARTS[name]["requires"], check=False)[0]:
            skipped[name] = SETUP
            print(f"\n{name}: skipped ({SETUP})", flush=True)
    todo = [p for p in parts if p not in skipped]

    # the City's files, each once: those that change fetched fresh, the rest only if missing
    fresh = list(dict.fromkeys(f for p in todo for f in PARTS[p].get("toronto", [])))
    once = list(dict.fromkeys(COMMON_ONCE + [f for p in todo for f in PARTS[p].get("toronto_once", [])]))
    run(["download.py", "--toronto", *once])
    if fresh:
        run(["download.py", "--toronto", *fresh, "--fresh"])

    done = {}
    for name in todo:
        part = PARTS[name]
        for step in part.get("fetch", []) + part["build"]:
            run(step)
        done[name] = changed(part["data"])
        if not done[name]:  # nothing new: drop the retrieval-date-only changes
            git("checkout", "HEAD", "--", *part["dirs"])
            git("clean", "-fdq", "--", *part["dirs"])
        print(f"\n{name}: {'changed' if done[name] else 'nothing new'}", flush=True)

    pages = [p for p in PAGE_ORDER if any(done[n] and p in PARTS[n]["pages"] for n in done)]
    explorers = EXPLORERS if pages else []
    for page in pages + explorers if pages else []:
        run([page])

    any_change = any(done.values())
    today = dt.date.today().isoformat()
    title = f"Data refresh {today}: " + (", ".join(PARTS[n]["label"].split(" (")[0].lower() for n in done if done[n]) or "nothing new")
    if args.report:
        rows = []
        for n in parts:
            state = f"skipped: {skipped[n]}" if n in skipped else "**changed**" if done[n] else "nothing new"
            rows.append(f"| {PARTS[n]['label']} | {NEWS[n](at_head)} | {NEWS[n](now)} | {state} |")
        stat = git("diff", "--stat", "HEAD").stdout.strip()
        checks = [
            "The checks in each script's output passed (the run stops on a failed check); the workflow ran `npm test` and `npm run build`.",
            "Look over the changed pages in the preview or locally (`npm run dev`).",
        ]
        args.report.write_text("\n".join([
            f"Scheduled data refresh, {today} (`python pipeline/data_refresh.py {' '.join(parts)}`).",
            "",
            "| Part | Before | Now | |",
            "|---|---|---|---|",
            *rows,
            "",
            f"**Pages rebuilt:** {', '.join(p.removesuffix('.py') for p in pages + explorers)}." if pages else "**Pages rebuilt:** none.",
            "",
            "**Before merging** (merging deploys the site):",
            *[f"- {c}" for c in checks],
            "",
            "Each part's schedule and sources: `docs/data-catalogue.md`.",
            "",
            "<details><summary>Files changed</summary>",
            "",
            "```",
            stat or "(none)",
            "```",
            "",
            "</details>",
            "",
        ]))
        print(f"\nwrote {args.report}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"changed={'true' if any_change else 'false'}\ntitle={title}\n")
    print(f"\n{title}" + (f" (skipped: {', '.join(skipped)})" if skipped else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
