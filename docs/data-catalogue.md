# Data catalogue and update schedule

This catalogue lists every dataset behind the site: who publishes it, how often it changes,
what the site holds now, which pages use it, and how to refresh it. The second half is the
update schedule. The status is as of 2026-11-12.

How each source was checked and processed is set out in the script named in the last column,
each of which has a docstring and writes a `manifest.json`, in
[`pipeline/README.md`](../pipeline/README.md) and, for the forecast model's sources, in
[`data-sources.md`](data-sources.md).

## How a refresh works

- **Prices, short-term rentals, safety, housing, multiplexes and getting around refresh
  themselves.** A GitHub Actions workflow
  ([`data-refresh.yml`](../.github/workflows/data-refresh.yml)) runs on the schedule below,
  downloads what is new, rebuilds only the pages whose inputs changed, runs the tests and the
  build, and opens a pull request on the branch `data-refresh` with a summary. Review it and
  merge it; merging deploys. To do the same run by hand, use `make refresh-quarterly`,
  `make refresh-safety`, `make refresh-housing`, `make refresh-multiplex`,
  `make refresh-transport`, or `python pipeline/data_refresh.py prices rentals safety housing`.
  Housing needs the one-time setup below.
- **Each merged refresh is published as a release.** When a `data-refresh` pull request is
  merged, [`data-release.yml`](../.github/workflows/data-release.yml) makes a GitHub release
  tagged `data-YYYY-MM-DD`, with the refresh's report as its notes and a zip of each
  `pipeline/<source>/` folder it changed, that is, the committed tables and `manifest.json`.
  That is the data the site deployed with. For a release that was missed, because the workflow
  failed or because the refresh was run locally and committed without a pull request, run
  `gh workflow run data-release.yml -f pr=<number>` or `-f sha=<commit>`, or use Actions, Data
  release, Run workflow. A merge that already has a release gets no second one.
- **`pipeline/download.py` keeps what is already on disk.** To get a newer copy of a file,
  delete it from `pipeline/raw/` first or, for the City's files, use
  `python pipeline/download.py --toronto FILE ... --fresh`. Files that change upstream are
  listed under "Refresh with" below.
- **Two sources are downloaded by hand**, because their sites block scripts: EQAO's results,
  and Statistics Canada's census files on `www12.statcan.gc.ca`, which sit behind a bot
  challenge; `download.py` prints the URLs when it is refused. The three StatCan files that
  housing needs are kept in a GitHub release for the workflow (below), while schools, search
  and the census stay manual.
- **A few sources need a line of code or a decision per new edition:** Ontario's school
  files, the Landsat summers and the crime rate periods (each noted below).
- **After any page's data is rebuilt, rebuild the two explorers**, which read every page:
  `make explorer`, then `make neighbourhoods`. The kinds of neighbourhood do not change with
  it, because they are locked in `pipeline/kinds/` until the 2026 Census is fully out (below).
- **Then check and ship:** run `npm test` and `npm run build`, look over the changed pages and
  commit. Merging to `main` deploys (see the README's Deploy section).

## One-time setup

1. **Let the workflow open pull requests:** in the repository's Settings, Actions, General,
   Workflow permissions, tick "Allow GitHub Actions to create and approve pull requests".
2. **Upload the StatCan files housing needs** to a release named `pipeline-inputs` by running
   `make publish-inputs`, which needs the [GitHub CLI](https://cli.github.com) logged in, from
   the machine that builds the site. It uploads three files: `pipeline/raw/lda_000b21a_e.zip`,
   the 2021 DA boundaries; `pipeline/out/toronto_dwellings.csv`, the DA dwelling counts that
   `permits.py` caches from the 2011 to 2021 profiles; and
   `pipeline/out/toronto_da_geom.geojson`, which holds `build.py`'s DAs. Without the CLI, make
   the release on GitHub by hand: Releases, Draft a new release, tag `pipeline-inputs`, attach
   the three files, paste the release notes from `scripts/publish-inputs.sh`, which carry
   Statistics Canada's attribution, untick "Set as the latest release", and publish. The
   Statistics Canada Open Licence allows redistributing the files with that attribution; on a
   public repository, anyone can download them. Upload them again only if they change (the 2026
   Census rebuild). Until the release exists, the workflow skips housing and runs the rest.
3. **Run the workflow once by hand**, from Actions, Data refresh, Run workflow, with every part
   ticked, to see each source answer from GitHub's network. With nothing new it opens no pull
   request; the run's summary says what it found.

GitHub turns off a scheduled workflow after 60 days without activity in the repository and
emails to say so, after which one click turns it back on.

## Catalogue

"On the site" is the latest period the site holds. "Upstream" is how often the
publisher changes it.

### Census (Statistics Canada)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Census Profile by dissemination area (DA), 2021 and 2016 (`98-401-X2021006`, `98-401-X2016044`) | every five years | 2021 | Census map, Census Insights, Data and Neighbourhood Explorers, the census measures every page correlates with | by hand (www12); `make data` |
| 2011 Census and National Household Survey by DA; 2006 Census Profile by DA (Borealis copies of the DLI files) | never | 2011, 2006 | 2011 map, Census Insights, Neighbourhood Explorer's "Since 2006" | static |
| DA boundary files (2006, 2011, 2016, 2021), DA correspondence files, 2021 FSA boundaries | with each census | 2021 | maps, search, every neighbourhood figure built from DAs | by hand (www12) |
| Consumer Price Index, annual average, Toronto (`18-10-0005`, Web Data Service) | annual, in January | the census years 2005 to 2021 | restating earlier censuses' dollars (`cpi.json`) | `make cpi` (only needed with a new census) |
| City and CMA series: population estimates, tax-file income, labour force, CMA building permits (`17-10-0155`, `11-10-0239`, `14-10-0459`, `34-10-0292`, Web Data Service, series by series) | annual or monthly; revised | as retrieved 2026-11-18 | Housing Insights (context), forecasts | `python pipeline/series.py`, then `make housing-insights` |

Open Government Licence – Canada (Statistics Canada Open Licence for the Web Data Service).

### Sale prices (TRREB)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Community Housing Market Reports, Toronto Central, East and West: sales and median price by community, all home types | **quarterly**, posted 8 to 12 weeks after the quarter ends (Q4 2025 on Feb 26, 2026, Q1 2026 on June 4, Q2 2026 on Sept 23) | 2011 Q4 to 2026 Q2 | Sale Prices; a yearly figure (the mean of four quarters, complete years only) in the Data and Neighbourhood Explorers; correlations on Safety and Trees | **automated** (quarterly). By hand: `python pipeline/download.py --trreb` fetches the three PDFs for each new quarter into `pipeline/raw/trreb_community/`; `python pipeline/trreb.py --new`; `make price-insights` |
| Market Watch, City of Toronto, May (median and average price, all home types) | monthly | May 2011, 2016, 2021, 2026 | the City's 2026 dwelling-value nowcast (Forecasts) | by hand, read into `docs/forecast-spec.md`; not needed again until the next value forecast |


### Schools (Ontario)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| School Information and Student Demographics, one file per school year (data.ontario.ca): enrolment, location, Grade 3 and 6 results, demographics | annual; a preliminary file, then a final one (2024-25 final posted September 2026) | school years to 2024-25 | Schools, School Forecasts, the explorers, correlations on other pages | add the file to `SCHOOLS` in `download.py` and `SCHOOLRAW` in the `Makefile`; `make schools`, `make school-insights` |
| EQAO Achievement Results, Grade 3 and 6, by school | annual, late September to October (the 2024-25 release was held back by the Minister until later in the fall) | 2025-26, in the forecasts only | School Forecasts (scoring the frozen forecast) | by hand from eqao.com/about-eqao/open-data into `pipeline/raw/eqao/`; `make eqao` (reads the 2025-26 files by name: extend it for 2026-27) |

Open Government Licence – Ontario.

### Housing (City of Toronto, CMHC)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Building permits, cleared (2000-2016, since 2017) and active | daily | retrieved 2026-10-30 (2026 partial) | Housing, the explorers, New building theme | **automated** (March). By hand: `download.py --toronto … --fresh`; `make permits` |
| Homes proposed in multiplex projects by ward and month (`pipeline/sixplex/`): the projects of `pipeline/multiplex/projects.csv`, with the dwelling units each creates from the building permit files, dated by application or revision | daily | whole months to 2026-10 | Sixplex zoning (Experiments) | **automated** (monthly, with multiplexes: `make refresh-multiplex`). By hand: `make sixplex-data` then `make sixplex` |
| Low-rise residential parcel addresses and homes proposed in multiplex projects by Chapter 10 zone, neighbourhood, ward and month (`pipeline/fourplex/`): baseline lot counts held fixed on `--refresh` | daily (permits) | whole months to 2026-10 (lots fixed 2026-12-01) | Fourplex zoning (Experiments) | **automated** (monthly, with multiplexes: `make refresh-multiplex`). Full rebuild including lots: `make fourplex-data` then `make fourplex` |
| Zoning By-law 569-2013 (`Zoning Area - 4326.gpkg`, `zoning-by-law` on Toronto Open Data) | as available | retrieved 2026-12-01 | Fourplex zoning (`pipeline/fourplex.py`) | static (`toronto_once` in `data_refresh.py`; `download.py --toronto toronto_zoning_4326.gpkg --fresh` to update) |
| Development applications; apartment building registration; rental demolition and replacement; affordable rental pipeline | daily to quarterly | retrieved 2026-12-02 | Housing, the explorers | **automated** (March). By hand: `download.py --toronto … --fresh`; `make city` |
| Multiplexes: houseplexes of 3 to 6 units read from the building permits (cleared since 2017, active), with the address points | daily | applications January 2017 to October 2026 (whole months; retrieved 2026-11-23) | Housing (multiplex section, neighbourhood measure), the Data Explorer | **automated** (monthly, the 18th). By hand: `make refresh-multiplex`, or `download.py --toronto toronto_permits_cleared_2017.csv toronto_permits_active.csv toronto_address_points_4326.csv --fresh`; `make multiplex`; `make housing-insights` |
| CMHC starts, completions and under construction by census subdivision | monthly | to September 2026 | Housing | `make cmhc` (fetches new months itself) |
| CMHC Rental Market Survey (October) by zone and City | annual; each October survey is published that winter | to the October 2025 survey | Housing, the explorers | `make cmhc` |
| CMHC survey zone boundaries (2017) | rarely | 2017 | Housing (zone to neighbourhood) | static |

Then run `make housing-insights`, or `make refresh-housing` for all of it. City data: Open
Government Licence – Toronto.

### Safety (Toronto Police Service, City of Toronto)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Neighbourhood Crime Rates (counts, rates and population by neighbourhood and year) | annual; 2025 posted February 20, 2026 | to 2025 | Safety (checks every count against it) | **automated** (March); the five files below refetch with `download.py --toronto … --fresh` |
| Community Safety Indicators (assault, break and enter, auto theft, robbery, theft over); shootings and firearm discharges; homicides | quarterly | complete years to 2025 | Safety, the explorers, correlations on Trees | delete those three raw files |
| Collisions with people killed or seriously injured (KSI) | daily, with records arriving months to over a year late | to 2025 (the latest year runs low) | Safety, the explorers | delete `toronto_ksi_4326.csv` |

Then run `make crime`, `make safety` and `make trees-page`, or `make refresh-safety` for all of
it. The site shows only complete years, so a quarterly upstream change needs no quarterly
refresh. `crime.py`'s five-year `PERIODS` end at 2021-2025, so when 2026 is complete, decide
how the rates' periods move on.

### Trees and heat

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Street Tree Data (City) | irregular, a few times a year (last June 4, 2026) | that copy: 688,335 trees | Trees, the explorers | **automated** (quarterly). By hand: `make street-trees`, which redoes the street-tree figures and leaves canopy and heat alone; then `make trees-page` |
| Topographic Mapping, physical location of trees: a point and height for each tree found in aerial LiDAR (City) | **quarterly** file; its contents are one extraction dated January and May 2021 | 1,249,150 trees | Trees (how tall, and whose) | **automated** (quarterly). By hand: delete `toronto_topo_trees.zip`; `make tree-points`, `make trees-page` |
| 2018 Tree Canopy Study land cover (City) | one-off; no newer study published | 2018 | Trees, the explorers | static until a new study |
| 2008 tree cover by neighbourhood (Wellbeing Toronto) | never | 2008 | Trees (canopy change) | static |
| Landsat 8 and 9 summer surface temperature (USGS, through Microsoft Planetary Computer) | every summer | summers 2022-2025 (11 clear passes) | Trees, the explorers | extend `SUMMERS` in `trees.py`; `make trees` |

Then run `make trees-page`. Landsat data courtesy of the U.S. Geological Survey.

### Getting around (City of Toronto)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Bike Share Toronto Ridership Data: every trip, a zip per year (Toronto Parking Authority) | **monthly**, 6 to 10 weeks after a month ends | January 2017 to September 2026 (44.1 million trips); by neighbourhood from 2019 | Getting around | **automated** (monthly). By hand: delete the current year's `toronto_bikeshare_<year>.zip` (and last year's through April); `make bikeshare` (or `python pipeline/bikeshare.py <years>` once fetched) |
| Bike Share's station list (GBFS `station_information`, live) | live | the list on the day of the last run; removed stations keep the place `pipeline/bikeshare/stations.csv` has for them | Getting around (where a station is, docks) | read by `bikeshare.py` on every run |
| Private Transportation Companies summary: daily ride-hail trips, fares, waits, vehicles | **monthly**, about two months behind | January 2018 to September 2026 | Getting around | **automated** (monthly). By hand: `make transport` after deleting `toronto_ptc_summary.csv` |
| TTC Subway Delay Data | **monthly** | January 2014 to October 2026 | Getting around | as above (`toronto_subway_delays_2025.csv` is the open file; a new year may start a new one, to add to `download.py`) |
| TTC Routes and Schedules (GTFS) | **about every six weeks**, with each board period | the period from November 1, 2026; one more period is kept with each new one | Getting around (service and reach by neighbourhood, stations) | **automated** (monthly). By hand: `make ttc` after deleting `toronto_ttc_gtfs.zip`. The City keeps only the current schedule, so a period missed is gone |
| Permanent Bicycle Counters, daily counts | **monthly** | April 2023 to July 2026, the four sites that counted every month | Getting around | as above (`toronto_bicycle_counters_daily.csv`) |

Then run `make transport-page`, or `make refresh-transport` for all of it. The trip files are
large, at 1.8 GB for 2017 to 2026, so `make download` leaves them out and `pipeline/bikeshare/`
keeps their counts by station and month. A refresh reads the current year's file, last year's
through April, and any earlier year still missing a month, re-fetching that year's 90 to 390 MB
zip each month until the month lands. Revisions to completed older years need a manual
re-fetch.

TTC ridership by route, station or month is not on the portal, which is why transit appears
through its schedule and its delays; the last ridership files end in 2017 to 2019. On the
portal but not yet used are ride-hail trips by pickup and drop-off ward and hour, traffic
counts at intersections, and bus and streetcar delays.

### Elections (City of Toronto)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Mayoral results by voting subdivision, voter statistics, subdivision boundaries | each election | 2022 general election, 2023 by-election | the explorers, correlations on Safety and Trees | `make elections` |

The results of the October 26, 2026 general election are posted, but its voting subdivision
boundaries are not, and its subdivisions are renumbered. Add it when `elections-subdivisions`
gets a 2026 layer, as `elections.py` explains. The next general election is October 2030.

### Short-term rentals

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| Inside Airbnb listings for Toronto (CC BY 4.0) | **quarterly** scrapes (mid-December, March, June, September); the site lists only the last 12 months, older ones are by request | Dec 12, 2025 to Sept 16, 2026 | the explorers (Housing costs theme), correlations on Safety and Trees | **automated** (quarterly). By hand: `python pipeline/download.py --insideairbnb` adds a newer scrape the site lists to `pipeline/rentals/snapshots.json` and fetches every scrape there; `make rentals` |
| Short-term rental registrations (City) | daily snapshot, no history | Nov 11, 2026 | compared with the latest scrape | delete `toronto_str_registrations.csv`; `make rentals` |

The page lists only the last 12 months, so a new scrape should be added within a year, which
the quarterly run does. Older files still answer at the same address, but that is not promised.

### Geography and search (City of Toronto)

| Data | Upstream | On the site | Used by | Refresh with |
|---|---|---|---|---|
| 158 neighbourhoods (and the historical 140) | when the City redraws them (last 2022) | 158 | every page | check yearly that the package is unchanged |
| City wards (25) | after a ward boundary review | 25 wards | map overlays, rental registrations | `make overlays` if changed |
| Address points; centreline intersections | daily | 2026-10-26 copies | the map's address search | delete both raw files; `make search` |
| Street map: Protomaps daily build of OpenStreetMap (zoom 0-14, Toronto and a margin); Noto Sans label glyphs | daily; Protomaps keeps a week of builds | build of 2026-11-13 | the census maps' background (`/census/`, `/2011/`) | delete `web/public/basemap.pmtiles`; `make basemap` (rarely needed; the streets change slowly). Data © OpenStreetMap contributors (ODbL); tiles and style by Protomaps (BSD-3-Clause) |

### Ingested, not on the site

The pipeline ingests CIMD 2021 and ON-Marg 2021, which are deprivation indexes by DA whose next
editions will follow the 2026 Census, along with DineSafe inspections and the demography and
permits model inputs. None of these has a schedule until a page uses it.

## Update schedule

The quarterly run is driven by TRREB and Inside Airbnb; everything else is annual or
follows the census. Each run ends with the explorers and the checks in "How a refresh
works".

### Quarterly (automated)

The workflow runs on the 12th and 26th of March, June, October and December. By then, TRREB's
report for the previous quarter is usually up – Q4 by early March, Q1 by mid-June, Q2 by early
October and Q3 by mid-December – and Inside Airbnb has posted its latest scrape. A run before
TRREB posts finds nothing new for prices, in which case the next one picks the quarter up; a
run with nothing new at all opens no pull request. These are its steps, which
`make refresh-quarterly` runs by hand:

0. Trees: fetch the City's street-tree inventory and redo the street-tree figures alone
   (`trees.py --street-trees`), leaving canopy and heat untouched. Then fetch the City's tree
   points and recount them (`tree_points.py`). Because the points have been the same 2021
   extraction since they were first read, that half of the step is a watch for a new one. A
   changed inventory rebuilds the Trees page and the two explorers.
1. TRREB: fetch the new quarter's three reports and add them to `community.csv`
   (`download.py --trreb`, `trreb.py --new`).
2. Inside Airbnb: add any newer scrape and rebuild the rental layer
   (`download.py --insideairbnb`, `rentals.py`), for which the City's registrations, address
   points and wards are fetched fresh.
3. The pages whose inputs changed: Sale Prices; then Safety and Trees, which correlate with
   prices and rentals; then the two explorers.
4. `npm test`, `npm run build`, and a pull request.

The explorers' yearly sale price changes only in March, when Q4 completes a year, so the June,
October and December runs mostly move the Sale Prices page. Registrations alone do not make a
pull request, because they are not on the site and wait for the next scrape.

The same workflow runs on the 18th of every month for Getting around and multiplexes, which
`make refresh-transport` and `make refresh-multiplex` do by hand. For multiplexes, it fetches
the permit files and address points fresh, rereads the houseplexes applied for to the last
whole month (`multiplex.py`) and rebuilds the Housing page. A month's applications are in the
daily files well before the 18th. A revision or a permit issued since the last run also counts
as new.

For Getting around, the workflow fetches Bike Share's file for the current year, last year's
through April and any earlier year still missing a month. Last year's file is fetched through
April because its final months arrive 6 to 10 weeks into the new year. The workflow also
fetches the ride-hail summary, the subway delay file, the bicycle counters and the TTC's
schedule, then recounts them and rebuilds the page. A new schedule period adds a period to the
TTC's service figures, so the monthly run is what builds their history. The two explorers are
rebuilt after it, since Bike Share trips by year and the TTC's service are among their
measures. Because the kinds of neighbourhood are locked, the rebuild never regroups them. A
month with nothing new opens no pull request.

If a run fails, the Actions tab shows which step failed. The cause is usually a source that was
down, which calls for a rerun, or a check in one of the scripts, that is, a change in a
publisher's format to fix by hand.

### Annual

| When | What | Why then |
|---|---|---|
| **March**, with the quarterly run (automated) | Safety: all five police files, `crime.py`, the Safety and Trees pages (`make refresh-safety`) | the Neighbourhood Crime Rates file for the past year is posted in February |
| **March**, with the quarterly run (automated) | Housing: permits, the City's housing files, CMHC, the StatCan series, the Housing page (`make refresh-housing`) | closes the past year's permits and starts; the Rental Market Survey and population estimates are out by then |
| **October** | Schools: EQAO's results by hand, Ontario's school file if a new one is posted, `make schools`, `make school-insights`, `make eqao` | EQAO publishes in late September or October |
| **October** | Trees: the new summer's Landsat passes, `make trees`, `make trees-page` (street trees are in the quarterly run) | the summer's scenes are in by then |
| **October** | Search: address points and intersections, `make search` | yearly is enough for new addresses |
| **October** | Check the neighbourhood and ward packages are unchanged | |

Schools, trees and search are done by hand in October, in one manual run a year with the
explorers rebuilt once at the end. Do it after merging October's automated pull request, so
that the two do not collide.

### Census cycle and one-offs

| When | What |
|---|---|
| When the City posts the 2026 voting subdivisions | Add the October 26, 2026 election (`elections.py`). |
| February 10, 2027 | 2026 Census population and dwelling counts. |
| May 5, 2027 | Age; type of dwellings (detached houses, tall apartments). |
| July 14, 2027 | Income; families and households. |
| September 8, 2027 | Housing (tenure, shelter costs, dwelling value, condos, period built, crowding). **Score the Dwelling Value Forecast** against it. |
| September 28, 2027 | Mobility (movers); poverty (low income, LIM-AT, is probably here). |
| Late September to October 2027 | EQAO 2026-27: **score the 2026 to 2027 School Forecast**. |
| October 27, 2027 | Immigration. |
| December 1, 2027 | Education (degrees). Every census measure on the site is then out. |
| After December 1, 2027 | **Recut the kinds of neighbourhood**: once the explorers hold the 2026 Census, `make kinds-recut`, read its table, and write the new kinds' names in `pipeline/kinds/names.json` (`pipeline/kinds.py` has the reasoning). `make kinds` at any time reports how the locked kinds hold on current data. |
| Early 2028 | **The 2026 Census rebuild**: 2026 DA boundaries and the 2021 to 2026 correspondence, the census map on 2026 with 2021 to 2026 change, Census Insights and the Neighbourhood Explorer's history extended, the CPI for income year 2025, new tiles and search. A project, not a routine run. |
| October 2030 | Next municipal general election. |

Census dates are from Statistics Canada's [2026 Census key content release
schedule](https://www.statcan.gc.ca/sites/default/files/documents/2026-09/census-2026-key-content-release-schedule.pdf).
In 2021 the DA-level profile grew with each release. The dates of the 2026 boundary and
correspondence files are not confirmed.

The census rebuild could be split: a first pass after September 8, 2027 would put income and
housing, which make up most of the census map, on 2026, with the rest following in December.
