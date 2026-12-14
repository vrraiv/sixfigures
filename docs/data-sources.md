# Data sources for the forecast model

For every dataset the site uses, its update cadence and the update schedule, see
[data-catalogue.md](data-catalogue.md).

This document catalogues the data beyond the census profiles already in the pipeline, what each
source would do for the forecasts, and the order to ingest it in. Every table number, dataset
and file below was looked up on 2026-10-30, in StatCan's Web Data Service, the City's CKAN API
and Borealis, not taken from memory. Anything not confirmed says so.

## What the model needs

- **Targets:** The 27 measures on the maps (`pipeline/measures.py`) cover incomes, low income
  and transfers, housing costs and tenure, dwelling types and age, education, mobility,
  immigration, and age groups. The elementary school score (Grade 3 and 6 test results, below)
  is also a target, on its own annual timeline.
- **Panel unit:** There are two candidates.
  - *The City's 158 neighbourhoods.* These are already constant across every census: each
    year's DAs carry a 158-model neighbourhood. `insights.json` has the 2011, 2016 and 2021
    figures, validated against the City's 2021 profile. The unit is cheap; every source below
    can be summed to it.
  - *2021 DAs.* At about 3,700 units, these are finer, but each earlier census has to be
    carried onto 2021 boundaries through the correspondence files, and small-area noise is
    large, since the 2011 NHS zeroes small cells. The 2016-2021 and 2016-2011 correspondence
    files are in hand; 2006-2011 is a manual download.
- **Backtest:** Fit on 2006, 2011 and 2016, forecast 2021 and score against the 2021 Census.
  The 2020 income year is pandemic-affected (CERB), and the score has to be read with that in
  mind.
- **Live horizon:** Forecast 2025 to 2027 from 2021, to be scored by the 2026 Census.
  Statistics Canada plans all major 2026 releases by December 2027, starting with population
  and dwelling counts, which are expected in early 2027. Check the [release
  schedule](https://www.statcan.gc.ca/sites/default/files/documents/2026-09/census-2026-key-content-release-schedule.pdf)
  for the income and housing dates.

Each source below has a role:

| Role | Meaning |
|---|---|
| Target history | Another census of the targets themselves |
| Annual driver | Varies by small area between censuses; enters the model |
| City anchor | City- or metro-wide annual series that pins the overall level |
| Validation | Checks a result; not a model input |

Each source also has an origin flag for the backtest. A source is "known" if it was available
at the forecast origin, such as 2016 data for a 2016-to-2021 forecast, and "oracle" if it is
only known after the fact, such as permits issued 2016-2021. A backtest using oracle drivers is
a conditional forecast and has to be scored and labelled that way.

## Catalogue

### Statistics Canada (Web Data Service: scripted; series calls only since November 2026)

| Source | Table | Years | Geography | Role | Origin | Check after ingest |
|---|---|---|---|---|---|---|
| Population estimates, July 1 | 17-10-0155 | 2001-2025 | CSD (Toronto C) | City anchor | known to origin year | 3.3-4.4% above the census counts in 2011, 2016 and 2021 (the estimates adjust for census undercoverage) |
| Income of individuals (T1 Family File, from tax records): median income by source | 11-10-0239 | 1976-2024 | CMA (Toronto) | City anchor (income after 2020) | known | 2015 and 2020 move with the census medians |
| Labour force characteristics, 3-month moving average | 14-10-0459 | 2011-2026 | CMA | City anchor | known | 2021 unemployment near census |
| Building permits by type of structure and work | 34-10-0292 | 2018-2026 | CMA (the 66 geographies are CMAs) | City anchor | oracle in backtest | sum of City permits within the CMA total |
| Consumer price index | 18-10-0005 | annual | Toronto | Restating dollars (in use, `cpi.json`) | known | already in the pipeline |
| Canadian Housing Statistics Program: ownership and property use | 46-10-0053, 46-10-0054 | 2018-2022 | CSD and CMA | Validation (owner share, investor-owned) | known | marked **inactive**: look for the replacement table before using |
| Components of population change | 17-10-0136 | 2001-2021 | CMA, 2016 boundaries | City anchor (migration) | known | inactive; check for the 2021-boundary successor |

City-level permits come from the City's data, not 34-10-0292. Each pull records
its retrieval date, as `cpi.json` does, because population estimates and
T1FF figures are revised.

T1 Family File income below the CMA, by census tract or postal area, is not available openly.
It is a custom request to StatCan's Income Statistics Division and is likely paid. It would be
the best annual driver for the income measures, so it is worth an enquiry, but the plan does
not depend on it.

### City of Toronto Open Data (CKAN API: scripted)

| Source | Dataset | Years | Geography | Role | Origin | Check after ingest |
|---|---|---|---|---|---|---|
| Cleared building permits | `building-permits-cleared-permits` (since 2017; 2000-2016 file) | 2000-today, daily | address (`GEO_ID`) to DA and neighbourhood | Annual driver: dwelling units created and lost | oracle in backtest | GEO_ID match rate to address points per year; units summed by census interval vs census dwelling change |
| Active building permits | `building-permits-active-permits` | today | address | Live driver (units in the pipe) | known for the live forecast | as above |
| Development applications | `development-applications` | 2008-today, daily | coordinates (X, Y; NAD27 MTM 10, EPSG:2019) | Live driver (proposed projects) | known | 8,622 applications in 26,648 rows (one per address); **no unit count field**, units only in the free-text description, so a parser and a match rate |
| Apartment building registration | `apartment-building-registration` | monthly | address | Annual driver (purpose-built rental stock: units, year built) | known | units vs census renter households by neighbourhood |
| Social and affordable housing units | `active-affordable-and-social-housing-units` | quarterly, 2020-2026 | city-wide totals only | Not usable by neighbourhood | | |
| Affordable rental housing pipeline | `upcoming-and-recently-completed-affordable-housing-units` | current snapshot (no dates) | coordinates | Driver (subsidized tenants) | today only | 277 projects; no history, so no backtest use |
| Demolition and replacement of rental units | `demolition-and-replacement-of-rental-housing-units` | quarterly | address | Driver (rental loss) | oracle in backtest | addresses match |
| Neighbourhood crime rates | `neighbourhood-crime-rates` | 2014-2025 | 158 neighbourhoods (HOOD_ID = nbhd_id) | Check; Environics population 2014-2025 (implied by count / rate) | known | ingested: `pipeline/crime/population.csv` |
| Community Safety Indicators (formerly Major Crime Indicators) | `major-crime-indicators` ("Community Safety Indicators.csv") | reported 2014-today, quarterly | point offset to nearest intersection, with HOOD_158 | Annual driver (exploratory): assault, B&E, auto theft, robbery, theft over | known | recomputed by report year vs Neighbourhood Crime Rates: 92-99% of neighbourhood-years exact, totals within 0.3% |
| Shootings & firearm discharges | `shootings-firearm-discharges` | 2004-today, quarterly | as above | Annual driver (exploratory) | known | 100% exact vs Crime Rates; discharges under-recorded before 2015 |
| Homicides | `police-annual-statistical-report-homicide` ("Homicides - 4326.csv") | 2004-today, quarterly | as above; one row per victim | Annual driver (exploratory) | known | 100% exact vs Crime Rates (victims) |
| KSI traffic collisions | `motor-vehicle-collisions-involving-killed-or-seriously-injured-persons` | 2006-today, daily; months-to-a-year reporting lag | coordinates + 158-model neighbourhood name; one row per person | Annual driver (exploratory): collisions, persons killed or seriously injured by road user | known | names match insights.json; point-in-polygon agrees 92% |
| DineSafe | `dinesafe` | rolling ~3 years, daily | coordinates | Exploratory (food premises, inspections, infractions) | known | 20,118 establishments, all placed |
| Short-term rental registrations | `short-term-rentals-registration` | current snapshot (no dates) | address, FSA, ward | Exploratory | today only | 8,586 registrations (2026-11-11); no history, so no backtest use; ingested by `pipeline/rentals.py` |
| Municipal election results (Mayor) | `election-results-official` (2022), `elections-official-by-election-results` (2023 by-election), `elections-voter-statistics`, `elections-by-election-voter-statistics`, `elections-subdivisions` | 2022, 2023 (2026 results posted, no boundaries yet) | voting subdivision to DA and neighbourhood | Exploratory (turnout and vote shares against census income) | known | ward and city totals equal the workbooks and the Clerk's declarations (551,890; 724,638); electors vs 2021 population r 0.94 by neighbourhood |
| Street trees | `street-tree-data` | as available (2026-06-04) | points (geocoded, many to the parcel address) | Exploratory: trees per ha, DBH, species by DA | today only | 688,335 rows = datastore total; 22 outside DAs; City street trees only, no parks or private |
| Tree cover by neighbourhood, 2008 | `wellbeing-toronto-environment` ("Tree Cover", reference period 2008) | 2008 | 140-model neighbourhoods (m2 of tree foliage) | Canopy change 2008 to 2018 (`trees.py --canopy-change`) | 2008 | 179.4 km2; against the 2018 land cover it reproduces the 2018 study's Table 35 (r 0.995 on the change) |
| Forest and land cover (2018 Tree Canopy Study) | `forest-and-land-cover` | 2018 | 8-class land-cover polygons (EPSG:2952) | Exploratory: canopy share by DA | 2018 | 166.4 km2 tree class, 26.2% of DA area; canopy share vs median household income r 0.43 |
| Toronto Employment Survey | `toronto-employment-survey-summary-tables` | annual | summary tables (geography to be checked) | City anchor (jobs) | known | |
| TTC routes and schedules (GTFS); transit-oriented communities | `ttc-routes-and-schedules`, `transit-oriented-communities` | current | stops, sites | Driver (new rapid transit near a DA) | known for opened lines | |
| Neighbourhood Profiles 2021 (158 model) | `neighbourhood-profiles` | 2021 | 158 neighbourhoods | Validation (already used) | | |

Permits need care: deduplicate by permit number across revisions, choose the date that assigns
units to a year, and check that old GEO_IDs still match today's address points. The date can be
the issued or the completed one, and completed is closer to when people move in. The GEO_ID
check is needed because the 2000-2016 file may differ in schema and retired addresses will not
match.

### Earlier censuses (Borealis, Data Liberation Initiative copies)

| Source | File | Years | Geography | Role | Status |
|---|---|---|---|---|---|
| 2006 Census Profile, Canada to DAs | `94-581-XCB2006002.IVT`, Borealis file 27195 (doi:10.5683/SP3/RFXZIF), 237,696,851 B, public | 2006 (income year 2005), mandatory long form | DA (2006 boundaries) | Target history: a fourth census, and the only pre-2016 one without the NHS's non-response gaps | Sampled at five offsets: data throughout, header signature valid (the damaged 2011 file was zeros). Downloaded (MD5 checked) and read: 3,556 Toronto DAs (`pipeline/profile2006.py`) |
| 2006 DA boundaries (`gda_000a06a_e.zip`, digital); 2011-2006 DA correspondence (`2011_92-156_DALand_ADsup_txt.zip`) | StatCan `www12` | 2006 | DA | Joins 2006 DAs to neighbourhoods; checks the join against 2011 | Manual browser download (bot challenge). Done: `pipeline/census2006.py` -> `pipeline/census/nbhd_2006.csv`; all 3,519 unchanged DAs match their 2011 neighbourhood |

With 2006, the backtest can fit on two intervals, 2006-2011 and 2011-2016, and score the third.
The 2006 profile has income in 2005 dollars, and rent, values and costs in 2006 dollars.
`cpi.json` has both years, which were added for Census Insights.

### CMHC (scripted: `download.py`, `pipeline/cmhc.py`)

| Source | Where | Years | Geography | Role | Origin |
|---|---|---|---|---|---|
| Rental Market Survey (October): vacancy, availability, average and median rent, rent change, units, with quality grades | Housing Market Information Portal table export (table 2.1.31.3, a form POST) | zones 2010-2025; City 2006-2025 | the 17 CMHC zones in the City; the City | Annual driver for rent and tenant measures | known |
| Starts, completions, under construction | [monthly CSD tables](https://www.cmhc-schl.gc.ca/en/professionals/housing-markets-data-and-research/housing-data/data-tables/housing-market-data/starts-completions-under-construction-census-subdivisions) | monthly, January 2021 on (2020 from the previous-year columns; March 2021 not online, rebuilt from year-to-date totals); by dwelling type from 2023 | CSD (Toronto) | City anchor (new supply) | oracle in backtest |
| Survey zone boundaries (2017) | CMHC's RMS 2017 geodatabase, as hosted by the `cmhc` R package's author | 2017 (zone names unchanged 2010-2025) | zones | Zone-to-neighbourhood lookup | |

The zones are CMHC's: `zone_nbhd.csv` gives each neighbourhood's 2021 renter households by
zone, and 152 of the 158 neighbourhoods sit at least 90% in one zone. `rms_nbhd.csv` weights
the zone figures by these households, so neighbourhoods in one zone share a value. The survey
covers only purpose-built rental, which in 2021 meant 269,975 units against 558,172 renter
households.

The HMIP's census-tract and CMHC-neighbourhood breakdowns return server errors for this table.
Before 2010 there are no zone figures, only metro and City totals. The 2017 boundaries hold
from 2012, the year in which about 2,800 units moved from Scarborough East to Central, so
2010-2011 use the two zones combined. The export matches CMHC's published 2025 Toronto tables.

### Ontario Ministry of Education (data.ontario.ca: scripted, `download.py`, `pipeline/schools.py`)

| Source | Where | Years | Geography | Role | Origin |
|---|---|---|---|---|---|
| School Information and Student Demographics: enrolment, coordinates, EQAO results (share at the provincial standard in Grade 3 and 6 reading, writing and math, Grade 9 math, the Grade 10 literacy test), school demographics (low income, parents without a degree, language, special education) | [school-information-and-student-demographics](https://data.ontario.ca/en/dataset/school-information-and-student-demographics), one xlsx per school year, Open Government Licence - Ontario | school years 2017-18 to 2024-25; tests written 2018, 2019, 2022-2025 (2023-24 preliminary) | school (coordinates) | Target (elementary score); school demographics as drivers | test results known to the test year; low income and parents without a degree are census-derived (below) |

### EQAO (eqao.com: downloaded by hand, `pipeline/eqao.py`)

| Source | Where | Years | Geography | Role | Origin |
|---|---|---|---|---|---|
| Achievement Results, Grade 3 and Grade 6: each school's share of fully participating students at the provincial standard in reading, writing and math (`pctOverall*_L34`) | [open data](https://www.eqao.com/about-eqao/open-data/), one zip per grade and school year, used under the [Open Government Licence - Ontario](https://www.ontario.ca/page/open-government-licence-ontario) (EQAO's Intellectual Property Use Policy). Cloudflare blocks scripted downloads, so the zips go into `pipeline/raw/eqao/` by hand | 2024-25 (the match) and 2025-26 | school (the Ministry's school number) | Target for 2026: the 2025-to-2026 score and the 2026-to-2027 forecast | test results known to the test year |

EQAO's 2024-25 file reproduces every Ministry 2024-25 Toronto score exactly, so its 2025-26
scores stand in for the Ministry's file, which does not have them yet
(`pipeline/schools/eqao_2026.csv`; see the forecast spec).

No tests were written in 2020 or 2021: the 2019-20 and 2020-21 files repeat the 2018-19
results, and `schools.py` checks that they match value for value. Grade 9 math was two tests,
academic and applied, until 2019 and one since, so the score uses Grades 3 and 6 only. It is
the mean of the six results over the English public and Catholic elementary schools without a
special condition. Each year, about 410-430 of about 630 in the City report all six.

No attendance areas are published; the City's school "district" layers are trustee wards.
`by_nbhd.csv` therefore gives the score two ways. The first is from each DA's nearest public
and Catholic schools, weighted by children, which covers all 158 neighbourhoods and is the
primary target. The second is from the schools inside the neighbourhood, which covers 140-142
of 158. The two correlate 0.89-0.92 by year. Between the 2019 and 2025 tests, neighbourhood
scores correlate 0.84 on the nearest schools and 0.82 on the schools inside, and school scores
correlate 0.67. Against the log of 2021 median household income, the correlation is about
0.56-0.58.

The low-income and parents-without-a-degree shares are not annual: the Ministry derives them
from Statistics Canada census data for the areas of students' postal codes. Their distribution
changes in the 2022-23 file, where low income tops out at 45% instead of about 70% and many
more schools sit at 10%. This suggests a switch from the 2016 to the 2021 Census, although the
Ministry's page does not name the vintage. A 2016-to-2021 backtest should use only the files
before 2022-23.

### Neighbourhood layers (`pipeline/places.py`; `make layers`)

These layers were checked and ingested on 2026-11-11. Each is placed with `pipeline/places.py`,
which puts points in the 2021 DAs by point-in-polygon and DAs in neighbourhoods by
`common.json`. For the DAs, it uses StatCan's boundary file when that is on disk and otherwise
the committed `toronto_da.pmtiles` at z13, with points in the slivers between tile pieces
snapped to the nearest DA within 2 m. Each script's docstring and `manifest.json` hold its
checks.

- **Crime and traffic injuries** (`pipeline/crime.py` → `pipeline/crime/`): the police files in
  the City table above, by neighbourhood and year, with five-year rates per 100,000 on 2021
  population. The neighbourhood is the police's own, assigned from the true location rather
  than from the intersection-offset point, so there is no DA table. Sexual assaults are not in
  the file. Firearm discharges are under-recorded before 2015; KSI's latest year fills in over
  a year or more.
- **Deprivation and food premises** (`pipeline/health.py` → `pipeline/health/`):
  - **CIMD 2021**, Ontario index (StatCan 45-20-0001, corrected 2024-10-22), by DA and
    neighbourhood, as population-weighted mean scores and the share in Ontario's top quintile.
    It is under the Statistics Canada Open Licence. 17 Toronto DAs are dropped or suppressed.
  - **ON-Marg 2021** (Public Health Ontario and St. Michael's) has the same shape and
    correlates with CIMD's matching dimensions at r 0.84 to 0.96. Its terms allow
    non-commercial use with credit and forbid modifying the content without permission, so its
    values go to `pipeline/out/` and are not committed until that is settled.
  - **DineSafe:** establishments, inspections, outcomes and infractions by neighbourhood and
    year.
  - **OCHPP** chronic-disease tables, which cover diabetes, asthma, COPD, high blood pressure,
    mental health visits and premature mortality on the 158 neighbourhoods, open only after a
    click-through agreement limiting use to non-profit health and wellbeing purposes, so they
    are not fetched.

- **Short-term rentals** (`pipeline/rentals.py` → `pipeline/rentals/`):
  - **Inside Airbnb** Toronto `listings.csv.gz`, CC BY 4.0 (credit "Source: Inside Airbnb,
    Toronto, <dates>"). The page lists four quarterly scrapes, from 2025-12-12 to 2026-09-16.
    Unlisted monthly files back to 2022-08 still answer at the URL pattern but are not used;
    older data is by request. Points are moved up to 150 m, so the layer is by neighbourhood
    only; 93% of listings with a registration number fall in the registered address's
    neighbourhood. The layer has listings, room types, short-term listings (a minimum stay
    under 28 nights, 39% of listings), active listings (reviewed in the last 12 months), Inside
    Airbnb's estimated nights, median price (none in 2025-12-12) and multi-listing hosts. The
    2026-03-19 scrape is about 30% smaller than the others.
  - **City registrations:** by ward and by neighbourhood, with 99.7% of addresses matched. The
    latest snapshot has 8,586 registrations against 8,554 short-term listings, and 93% of those
    listings show a registered number. This comparison is not a count of unregistered rentals,
    because one registration can cover several listings and platforms.

- **Mayoral elections** (`pipeline/elections.py` → `pipeline/elections/`): the 2022 election
  and 2023 by-election by poll, 2021 DA and neighbourhood. Subdivisions are split over DAs by
  estimated population, that is, each DA's 2021 population spread by its address points.
  Mail-in and advance polls, which account for 24% of 2022 votes and 22% in 2023, have no
  boundary and are allocated within the ward, each candidate by their election-day votes; the
  2023 long-term care poll goes to its buildings' polygons. `turnout_day` leaves the special
  polls out. By neighbourhood, turnout correlates with 2021 median household income at r 0.44
  in 2022 and 0.60 in 2023. The 2026 results are posted, but the subdivisions were renumbered
  and have no boundaries or voter statistics yet. Elections Canada's 2025 poll results can be
  fetched by script, but no 2025 polling-division boundaries are published; Elections Ontario's
  are PDF only.

- **Trees and heat** (`pipeline/trees.py` → `pipeline/trees/`): street trees and 2018 canopy
  share by DA and neighbourhood, and Landsat 8/9 Collection 2 Level-2 summer surface
  temperature from Microsoft Planetary Computer's STAC, which takes an anonymous SAS token;
  USGS's AWS bucket is requester-pays. The temperature comes from 11 passes in June-August
  2022-2025 that were at least 90% clear over Toronto. USGS's ST_B10 is empty over ~28% of the
  city, where emissivity data are missing, so LST is recomputed from the product's radiance and
  atmosphere bands with NDVI emissivity. The result is 0.58 C cooler than ST_B10 where both
  exist (sd 0.89). Per DA, the layer holds the median over passes of the mean (`lst_c`) and of
  the difference from each pass's city mean (`lst_anom`), which has r -0.69 with canopy share
  and -0.19 with median household income. Canopy share, not street trees per ha (r +0.16 with
  `lst_anom`), is the measure for heat. The script needs `rasterio`.
  - **The package's "2008 Tree Canopy Study" file is not 2008 data.** `cotlandcover.rar`, a
    617 MB RAR5 archive that `bsdtar` opens, is the 2018 land cover again, undissolved. Its
    class areas equal the 2018 geodatabase's to 0.01 km2; read as NAD27 MTM 10, its tree area
    by DA correlates 0.9999 with it. It was checked on 2026-11-11 and is not fetched.
  - **Canopy change 2008 to 2018** therefore uses the City's 2008 totals by neighbourhood
    (above). The 2008 map has one tree class, while the 2018 map splits tree from shrub by
    LiDAR height, so the city's change is -2.0 points with 2018 counted as trees only, or +2.7
    with trees and shrubs; the study's sampled headline is +1.8. The two readings'
    neighbourhood changes correlate 0.87, so the page shows change against the city's.

### Not pursued

MPAC property assessments and TRREB sales are not open. Teranet and other
commercial price indices are licensed. Postal-code conversion files are
DLI-licensed.

## Ingestion plan

Raw downloads go to `pipeline/raw/`, which git ignores, with their source, retrieval date and
checksum recorded. Derived, model-ready tables go to `pipeline/out/model/`, keyed by year and
by neighbourhood, and by DA where the source allows. Every script prints its own checks, as the
census scripts do.

1. **StatCan series** (`pipeline/series.py`, one WDS fetcher for all tables): 17-10-0155,
   11-10-0239, 14-10-0459, 34-10-0292, and `cpi.json` extended to every year from 2005. These
   are small, so they are committed as CSVs with retrieval dates. Ingesting them is a day's
   work.
2. **City permits to DAs** (`pipeline/permits.py`): both cleared-permit files and active
   permits are deduplicated, matched by GEO_ID to the address points already downloaded for
   search, and summed to DA and neighbourhood by year as units created and lost by structure
   type. The GEO_ID match rate by year decides whether the 2000-2016 file is usable. Permits
   are the biggest single driver for dwelling change.
3. **City housing stock and pipeline** (`pipeline/city_layers.py`): apartment registration,
   affordable and social housing, rental demolition and replacement, and development
   applications, with the same address matching.
4. **2006 Census:** Done. `pipeline/profile2006.py` reads the IVT with pyivt, and
   `pipeline/census2006.py` places the DAs with the 2006 boundaries and aggregates the measures
   to neighbourhoods as `insights.py` does for 2011-2021.
5. **CMHC:** Done. `make cmhc` fetches new editions and rebuilds `pipeline/cmhc/`, which holds
   City starts, completions and under construction by month, and rents and vacancy by zone and
   year, with a zone-to-neighbourhood lookup.
6. **Exploratory drivers:** crime rates, short-term rentals and transit, to be ingested only if
   the first model leaves error that they could plausibly explain.
7. **School results:** Done. `make schools` rebuilds `pipeline/schools/`, which holds EQAO
   results and school demographics by school and year, and the Grade 3 and 6 score by
   neighbourhood and test year.

## Decisions before modelling

These decisions were settled for the first models in [forecast-spec.md](forecast-spec.md).


- **Panel unit:** neighbourhoods first, recommended because their geography is constant, their
  figures are validated and they are fast, and DAs later if the neighbourhood model works.
- **Backtest:** 2016-to-2021 with known-at-origin drivers only, and a second, conditional run
  with permits as oracle drivers, reported separately.
- **2006:** whether to add it (item 4), which doubles the history the backtest can learn from.
