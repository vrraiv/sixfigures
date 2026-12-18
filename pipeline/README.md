# Data pipeline

`make data` (from the repo root, in WSL/Linux/macOS) runs:

1. `pipeline/download.py` – fetches the raw files into `pipeline/raw/` (gitignored).
2. `pipeline/build.py` (with `census2016.py` and `distributions.py`) – streams both profile
   CSVs, filters to Toronto, keeps the characteristics listed in `measures.py`, pivots,
   computes the renter and shelter-cost shares and joins to boundaries. It tags each DA with
   its City neighbourhood, links the years through the DA correspondence file, and writes
   `pipeline/out/toronto_da.geojson` and `pipeline/out/toronto_da_2016.geojson`, which hold
   every property, and `web/public/breaks.json`. Through `exports.py` it writes the CSV
   downloads in `web/public/data/`. Through `figures.py` it writes the geometry-only
   `pipeline/out/toronto_da_geom.geojson` and `toronto_da_2016_geom.geojson` that the tiles are
   cut from, plus the per-measure figure files in `web/public/data/figures/<year>/`.
3. `tippecanoe` – writes `web/public/toronto_da.pmtiles` and `toronto_da_2016.pmtiles`
   from the geometry-only GeoJSON.
   - `pipeline/census2011.py` does the same for the 2011 Census on its own. It streams the
     Ontario 2011 DA profile, computes the dwelling-type and age shares, joins the 2011
     boundaries and flags DAs kept unchanged in 2016. It writes
     `pipeline/out/toronto_da_2011_geom.geojson`, which holds only geometry and DA numbers, the
     figures that the page joins to the tiles (`web/public/data/figures/2011/`, through
     `figures.py`), `web/public/breaks_2011.json`, with the colour classes copied from
     `breaks.json`, and `web/public/data/toronto_da_income_2011.csv`. `tippecanoe` then writes
     `toronto_da_2011.pmtiles` for the `/2011/` page.
4. `pipeline/search_index.py` – writes `web/public/search.json` (address/intersection → DA
   lookup) and `pipeline/out/search_sample.json` for `npm test`.
5. `pipeline/overlays.py` + `tippecanoe` – writes boundary overlays to
   `web/public/overlays.pmtiles`. The layers are `nbhd`, `ward` and, if `raw/lfsa000b21a_e.zip`
   exists, `fsa`, for the FSAs whose code starts with M. Each has a `<kind>_label` layer of one
   point per area, placed inside the area by `representative_point`. The features' properties
   are `code`, `label` and `area_km2`.

Separately:

- `make cpi` – `pipeline/cpi.py` reads the annual-average all-items CPI for "Toronto, Ontario",
  or for Canada with `--geo Canada`, for the income and census years 2005-2021 from table
  18-10-0005-01. It reads the table through StatCan's Web Data Service, calling getCubeMetadata
  and then getDataFromCubePidCoordAndLatestNPeriods, writes `pipeline/cpi.json` and then runs
  `make breaks`. The last run, on 2026-10-26, gave Toronto 128.3 → 140.3 (×1.0935, vector
  v41695186); a Canada run returned 126.6 → 137.0, as published.
- `make breaks` – `pipeline/refresh.py` reapplies the CPI factor and histograms to
  `breaks.json` and rewrites the CSVs and figure files from `pipeline/out/*.geojson`, without
  the raw downloads. It checks that the GeoJSON matches the breaks, that is, that the counts of
  comparable DAs are the same.

The FSA boundary file comes from www12.statcan.gc.ca, whose bot challenge rejects scripts, so
`download.py` lists it as optional. To add FSAs, fetch
https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lfsa000b21a_e.zip
in a browser into `pipeline/raw/` and rerun `make overlays`.

Setup in WSL needs a Linux venv, because Ubuntu 24.04's system pip refuses installs under
PEP 668. Keep the venv off `/mnt/c`, which is synced by OneDrive and already holds the Windows
`.venv`:

```sh
python3 -m venv ~/.venvs/toronto-dash && . ~/.venvs/toronto-dash/bin/activate && make deps
```

Then install tippecanoe (below).

## Rebuilding without the raw files

Each script that reads a Statistics Canada profile keeps Toronto's rows of it, a few megabytes,
in `pipeline/extracts/` (`extracts.py`; the README there lists them). The extracts are
committed. Where an extract holds every characteristic that `measures.py` names, a script uses
it instead of the raw file, whatever the two files' dates. As a result, a fresh checkout, a
laptop without WSL or a cloud session can run

```sh
make deps
make from-extracts    # insights.py -> explorer_data.py -> affinity.py
```

and rebuild the neighbourhood figures and what is made from them, with no www12 download, no
pyivt and no tippecanoe. The one download is the City's neighbourhood outlines, which a script
can fetch. The DA figures, breaks and tiles still take `make data`, because they need the
boundary files.

`make extracts` collects the extracts on a machine that still has them in `pipeline/out/`,
loads each as the rebuild will, and says what is missing. An extract is rewritten only when it
lacks a characteristic. In that case, the script that reads it stops and names the raw file to
put in `pipeline/raw/`.

## Sources (downloaded 2026-10-26)

| File | Size | URL |
|---|---|---|
| `98-401-X2021006_Ontario_eng_CSV.zip` – Census Profile 2021, CDs/CSDs/DAs, Ontario only | 757,020,277 B (8.78 GB CSV inside) | https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/download-telecharger/comp/GetFile.cfm?Lang=E&FILETYPE=CSV&GEONO=006_Ontario |
| `lda_000b21a_e.zip` – 2021 DA cartographic boundary file, shapefile, English | 197,042,003 B | https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lda_000b21a_e.zip |

2016 Census and correspondence (downloaded 2026-10-26):

| File | Size | URL |
|---|---|---|
| `98-401-X2016044_ONTARIO_eng_CSV.zip` – Census Profile 2016, CDs/CSDs/DAs, Ontario only | 567,028,559 B (4.70 GB CSV inside) | https://www12.statcan.gc.ca/census-recensement/2016/dp-pd/prof/details/download-telecharger/comp/GetFile.cfm?Lang=E&FILETYPE=CSV&GEONO=044_ONTARIO |
| `lda_000b16a_e.zip` – 2016 DA cartographic boundary file, shapefile, English | 92,584,383 B | https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/files-fichiers/2016/lda_000b16a_e.zip |
| `2021_92-156-X_DALand_ADsup.zip` – 2021↔2016 DA correspondence with land-area share | 628,586 B | https://www12.statcan.gc.ca/census-recensement/2021/geo/aip-pia/correspondence-correspondance/files-fichiers/2021_92-156-X_DALand_ADsup.zip |

The 2006 Census (downloaded 2026-10-30) is used for the forecast backtest. Its DA profile,
94-581-XCB2006002, comes from the last mandatory long form, with income year 2005. It is one
Beyond 20/20 table in the Data Liberation Initiative's 2006 Profile Series deposit on Borealis
(doi:10.5683/SP3/RFXZIF, file 27195, 237,696,851 B, MD5 cba104748aa71c675022b64f2b309e51,
checked by `download.py`). `pipeline/profile2006.py` reads it with pyivt, as for the NHS, and
writes Toronto's CSD row and 3,556 DAs to `pipeline/extracts/toronto_profile_2006.csv`, with
the characteristics in `measures.CHARS_2006` and the income groups in
`measures.INCOME_GROUPS_2006`. Its Toronto population is the published 2,503,281; DA sums of
the 100% counts are within 0.04-0.7% of the city.

`measures.COMPARABLE_2006` records how each map measure stands in 2006. Of the map measures, 16
are the same concept. The three shelter-cost shares are near, because the 2006 base includes
households with zero or negative income. Low income, which is LICO rather than LIM-AT, is
different, as are dwelling value, owner costs and rent, which were published as averages.
Transfers, subsidized tenants, condominiums and crowding are not in the profile.

`make census2006` runs `pipeline/census2006.py`, which places the 2006 DAs in the 158
neighbourhoods and writes three committed files to `pipeline/census/`. `da_2006.csv` gives each
DA's neighbourhood. `nbhd_2006.csv` gives the same and near measures by neighbourhood,
aggregated as `insights.py` does, plus 2006's average rent, value and owner costs and LICO-AT
under their own names. `manifest.json` holds the checks and city values. The script needs two
files from www12, both listed in `download.py` and usually downloaded in a browser, as for the
other www12 files. They are the 2006 DA boundary file `gda_000a06a_e.zip` and the 2011↔2006 DA
correspondence `2011_92-156_DALand_ADsup_txt.zip`. The boundary file is the digital one, but
the cartographic `gda_000b06a_e.zip` works too.

All 3,519 DAs unchanged between 2006 and 2011 land in the neighbourhood the 2011 figures give
them. The profile stores suppressed statistics as 0; the script nulls them. Because 21 boundary
DAs are not in the profile and 5 had their 100% data suppressed, the DAs sum to 10,518 (0.4%)
fewer people than the city. `das_without_counts` marks the 23 neighbourhoods affected.

The 2011 Census files were downloaded on 2026-10-29. The 2011 DA profile is one zip for all of
Canada with a CSV per province. The zip uses Deflate64, which Python's `zipfile` cannot open,
so the Makefile uses `unzip`. Its CSV has no characteristic IDs, so `measures.CHARS_2011`
matches rows by Topic and Characteristic. Only the short form is in it. The 2011 long form was
the voluntary National Household Survey (NHS), for which StatCan never released DA data; its
NHS Profile downloads stop at census tracts.

A semi-custom DA tabulation went to universities through the Data Liberation Initiative. It is
product 99-014-X2011007, "all GNRs", that is, every DA, each with its non-response quality
flag. The University of Toronto Map and Data Library's deposit of it on Borealis (Scholars
Portal) is public, as one zipped Beyond 20/20 table. `download.py` fetches the zip, checks its
MD5 and extracts the table. A second Borealis deposit (hdl:10864/11372, file 16487) has the
same table unzipped, but that copy is corrupt as deposited and no reader opens it. The first
386 MB of its 395 MB are zeros, and only the dictionaries and footnotes at the end survive.

`pipeline/nhs2011.py` streams the table with `pyivt` and writes Toronto's rows to
`pipeline/extracts/toronto_nhs_2011.csv`: the CD, the CSD and 3,665 DAs, with the
characteristics in `measures.NHS_2011`. `census2011.py` joins them to the profile's DAs. pyivt
0.0.5 could not read this older table's `_Sort` and `_Decimals` member fields, and its
`to_arrow()` stopped with "referenced member text is not a byte vector"; 0.0.11 reads it.

`make pyivt` installs the pinned pyivt 0.0.11 and pyarrow from `pipeline/requirements-ivt.txt`.
There are wheels for Windows, Linux and macOS, so no WSL is needed. The scripts take the
geographies' codes, levels and data-quality fields from pyivt's member table and export only
the cells they keep, so each runs in about a second. A missing value, that is, a suppressed
cell, comes back as null and is written empty. In a check on November 16, 2026, with pyarrow
26.0.1 and Python 3.12 under WSL and 3.14 on Windows, `nhs2011.py`, `profile2006.py` and
`demography_ivt.py` reproduced the four files written on October 30-31 byte for byte. pyivt's
export interface has changed between releases, so check that the extracts come out the same
before moving the pin. Beyond 20/20 Browser opens the table too, but the R package `canivt` 0.5.0
does not read it in practice: it takes the geography count for 256, recovers no geography codes
and declines the 155.6 M-cell grid.

The NHS DA figures follow StatCan's own rule. DAs whose global non-response rate was 50% or
more, as given by the table's data-quality flag, are nulled; there are 266 of them. Separately,
20 of the 3,685 DAs are absent from the table altogether.

| File | Size | URL |
|---|---|---|
| `98-316-XWE2011001-1501.zip` – Census Profile 2011, dissemination areas, Canada (15 provincial CSVs; `-ONT.csv` is 891,059,541 B, 9.4 M rows) | 155,904,986 B | https://www12.statcan.gc.ca/census-recensement/2011/dp-pd/prof/details/download-telecharger/comprehensive/comp_download.cfm?LANG=E&CTLG=98-316-XWE2011001&FMT=CSV1501 |
| `gda_000b11a_e.zip` – 2011 DA cartographic boundary file, shapefile, English (EPSG:4269) | 150,420,759 B | https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/files-fichiers/gda_000b11a_e.zip |
| `2016_92-156_DALand_ADsup_csv.zip` – 2016↔2011 DA correspondence with land-area share | 427,653 B | https://www12.statcan.gc.ca/census-recensement/2011/geo/ref/files-fichiers/2016/2016_92-156_DALand_ADsup_csv.zip |
| `NHSprofile_Can_PR_CD_CSD_DA.zip` – NHS semi-custom profile 2011, Canada/PR/CD/CSD/DA, Beyond 20/20 (`.IVT` inside, 394,820,739 B; 59,408 geographies × 2,620 characteristics) | 101,809,139 B, MD5 56fa06ade0708b35c102e6a895cb3145 | https://borealisdata.ca/api/access/datafile/7750 (dataset doi:10.5683/SP3/8BFD0R) |

Listing pages:
- 2011 profile: https://www12.statcan.gc.ca/census-recensement/2011/dp-pd/prof/details/download-telecharger/comprehensive/comp-csv-tab-dwnld-tlchrgr.cfm?Lang=E
- NHS profile, which has no DA level: https://www12.statcan.gc.ca/nhs-enm/2011/dp-pd/prof/details/download-telecharger/comprehensive/comp-csv-tab-nhs-enm.cfm?Lang=E
- 2011 boundaries: https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2011-eng.cfm
- 2016 correspondence: https://www12.statcan.gc.ca/census-recensement/2011/geo/ref/cor-eng.cfm
  This is a form, and the file names are `2016_92-156_<DA_AD|DALand_ADsup|DB_ID>_<csv|txt>.zip`.

In 2011, Toronto had 3,685 DAs and a population of 2,615,060, as published. The 2016↔2011
correspondence gives flag 1 (same DA) to 3,671 2016 DAs and flag 3 (split from a 2011 DA) to
31, and has none many-to-many. The profile suppresses 20 DAs, 8 marked `..` and 12 marked `x`.
Ages come as five-year groups, which are summed to 0–14 and 65+ (`measures.AGE_SUMS_2011`).
City-wide shares are computed from the DA counts.

Listing pages:
- 2016 profile: https://www12.statcan.gc.ca/census-recensement/2016/dp-pd/prof/details/download-telecharger/comp/page_dl-tc.cfm?Lang=E
- 2016 boundaries: https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2016-eng.cfm
- correspondence: https://www12.statcan.gc.ca/census-recensement/2021/geo/aip-pia/correspondence-correspondance/index2021-eng.cfm?year=21

The City of Toronto Open Data files, under the Open Government Licence – Toronto, are resolved
at download time through the portal's CKAN `package_show` API. The portal intermittently
returns 504s, so `download.py` retries with backoff and checks the leading bytes before keeping
a file. The files are:

| File | Size | Dataset |
|---|---|---|
| `toronto_neighbourhoods_4326.geojson` – 158 neighbourhoods | 2,141,269 B | https://open.toronto.ca/dataset/neighbourhoods/ |
| `toronto_wards_4326.geojson` – 25 City wards (CKAN `city-wards`, "City Wards Data - 4326.geojson") | 1,148,140 B | https://open.toronto.ca/dataset/city-wards/ |
| `toronto_address_points_4326.csv` – Address Points (Municipal), Toronto One Address Repository | 183,485,596 B | https://open.toronto.ca/dataset/address-points-municipal-toronto-one-address-repository/ |
| `toronto_intersections_4326.csv` – Centreline Intersection file | 11,731,542 B | https://open.toronto.ca/dataset/intersection-file-city-of-toronto/ |

The address points are refreshed daily by the City; `search.json` is a snapshot of the
2026-10-26 file.

The City's boundary files have carried each area's code twice, as `AREA_SHORT_CODE` and
`AREA_LONG_CODE`, with the same values. On December 17, 2026 the City dropped `AREA_SHORT_CODE`
from the 158-neighbourhood file and from the table behind it; the names, codes and outlines did
not change. The scripts read the code through `places.area_code`, which takes `AREA_SHORT_CODE`
where a file still has it and `AREA_LONG_CODE` where it does not, and stops if the two disagree.
The ward and 140-neighbourhood files still have both.

The housing stock and pipeline files (downloaded 2026-12-02) are for the forecast model. They
are the apartment building registrations (3,611 buildings, 328,273 units), rental demolition
and replacement approvals (174, from 2017), development applications (8,639 from 2008, one row
per address) and the affordable rental housing pipeline. The last covers homes approved since
2020 under the City's HousingTO 2020-2030 Action Plan. It has no dates, so it is a snapshot
only. In it, 17 projects split a whole number of homes between affordable and RGI by a share,
rounded per neighbourhood and status. Left out are 369 pre-2020 affordable homes on 3 projects
and 5,432 market rental homes on 15 projects under the Purpose-Built Rental Program.

`make city` runs `pipeline/city_layers.py`, which places each record in a 2021 DA and the
figures files' neighbourhood. The first two files are placed by address and the others by
coordinates; the development applications' X and Y are in NAD27 MTM 10 (EPSG:2019). The script
reads unit counts from the development applications' descriptions and writes
`pipeline/city/*.csv` (committed) and `pipeline/city/manifest.json`, with match rates and
checks. The City's quarterly social and affordable housing counts have no geography, so they
are not used.

The school test results (downloaded 2026-10-31), for the forecast model, come from Ontario's
School Information and Student Demographics files, one per school year from 2017-18. They are
published on data.ontario.ca under the Open Government Licence - Ontario. `download.py` saves
them to `pipeline/raw/schools/`.

`make schools` runs `pipeline/schools.py`, which places each school by its coordinates in a
2021 DA and neighbourhood. It writes two committed tables and a `manifest.json` of checks.
`pipeline/schools/schools.csv` has the 828 schools in the City for every school year, with EQAO
results and demographic shares. `pipeline/schools/by_nbhd.csv` has the Grade 3 and 6 score by
neighbourhood and test year, computed both from the nearest schools to each DA and from the
schools inside the neighbourhood. The files write shares as "62%", as integer percents and as
fractions, sometimes in one column. Because there were no tests in the pandemic, the 2019-20
and 2020-21 files repeat the 2018-19 results. The script confirms them value for value before
dropping them, so the test years are 2018, 2019 and 2022-2025. The 2023-24 file is preliminary.
No attendance areas are published.

`make school-insights` runs `pipeline/school_insights.py`, which writes the School Insights
page's `web/public/schools.json` (committed) from those files. It holds the scored schools'
results and demographic shares by test year, the City's figures, checked against the manifest,
both neighbourhood methods and simplified neighbourhood outlines for the page's map.

Listing pages:
- Profile: https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/download-telecharger.cfm?Lang=E
  → "Comprehensive download files" → "Canada, provinces, territories, CDs, CSDs and DAs – Ontario only" → CSV.
  The older `.../download-telecharger/comp/page_dl-tc.cfm?Lang=E` URL now returns 404.
- Boundaries: https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21
  → English, Cartographic, Dissemination areas, Shapefile.

www12.statcan.gc.ca serves a Cloudflare bot challenge, so scripted downloads usually get
HTTP 403. `download.py` detects this, never saves the challenge page, and prints the URLs. Open them
in a browser and save the files to `pipeline/raw/`.

Since November 2026 the same block covers the Web Data Service's whole-table downloads
(`getFullTableDownloadCSV` and the zips it points to), from GitHub's runners, home and office
connections alike. Its series calls (`getCubeMetadata`, `getCodeSets`,
`getDataFromCubePidCoordAndLatestNPeriods`) still answer, so `series.py` and `cpi.py` read
every table series by series. Read that way, `series.py` rebuilt the committed tables
identically. If StatCan refuses those calls too, with a 403, `series.py` keeps the committed
copy and marks it `carried_over` in the manifest, and the scheduled refresh carries on.

The building permits (downloaded 2026-10-30), for the forecast model, are the City's cleared
permits for 2000-2016 and since 2017 and its active permits, from Open Data through CKAN
(`download.py`). `make permits` runs `pipeline/permits.py`, which keeps one row per permit. It
counts units created on building permits, and units lost on those and on demolition permits,
and it counts a project's units once where companion permits repeat them (about 2,300 units).
It places each permit by address in a 2021 DA and the figures files' neighbourhood. It then
writes `pipeline/permits/by_nbhd.csv`, the committed table of units by neighbourhood, year
issued and year completed, and `pipeline/out/permits_by_da.csv`.

GEO_ID alone places 30-90% of a year's units, because towers get new addresses. The
address-string and nearest-number fallbacks bring every issue year since 2000 to at least 87%.
Completion years are rough: the 2000-2016 file has no permit closed in 2007, and thousands of
old permits were closed administratively in 2025-2026. `pipeline/permits/manifest.json` holds
the run's checks against census household change and the CMA's permits in StatCan table
34-10-0292. The dwelling check reads total private dwellings from the raw 2011, 2016 and 2021
profiles once and caches them in `pipeline/out/toronto_dwellings.csv`.

The Housing page's multiplex section comes from `make multiplex`, which runs
`pipeline/multiplex.py` on the cleared (since 2017) and active permit files and the address
points. It writes `pipeline/multiplex/projects.csv`, committed, with one row per application
number that builds or converts to a houseplex of 3 to 6 units, and `manifest.json`. The files
have no multiplex flag, so the rules are the script's:
- The structure types have been stable since 2016 ("2 Unit - Detached", "3+ Unit - Detached",
  "3+ Unit - Semi-detached" and so on), but "3+ Unit" does not give a size. The size is read
  from the proposed use ("Sixplex", "6 Unit - Detached", "Multiplex - 6 Units", "Sfd - 5
  Units") or from the description ("construct a new three storey sixplex", "total of six
  dwelling units"). `DWELLING_UNITS_CREATED` counts only the units a permit adds, so a fourplex
  converted to five units records 1, and the field is no use for the size.
- Descriptions often name the units added ("add 2 units") or a lot's count ("6 freehold lots"),
  and an apartment building's descriptions name the units added inside it ("convert the garage
  into 5 units"). For that reason, a count after "add", "create" or "new" is skipped, and for
  single-family, apartment and multiple-unit structure types only the proposed use counts. A
  project whose text names more than six units, or whose proposed use names a business (a
  restaurant below, say), is left out.
- Revisions change sizes. For example, 24 137631 was filed as a fourplex in April 2024 and
  revised to five units in March 2026. A project takes its latest size and is dated by the
  first application that gave it that size (`sized`), while `applied` keeps the first.
- WARD_GRID's first three characters are the ward; S04, for example, is Ward 4, in the Toronto
  and East York district. The sixplex wards are therefore matched exactly by code, with no map.
- The rules were checked by hand. Before the rules on apartment buildings, lots and businesses
  were added, about one in ten of a sample of 30 five- and six-unit projects was not a
  houseplex. With them, a fresh sample of 30 since 2025, checked on November 23, 2026, had
  none. Each year, 15 to 35 "3+ Unit" projects have no size in the text and are counted in the
  manifest, not in the table.

The CMHC data are a model input, not part of the site. `make cmhc` runs `download.py`, which
adds new editions to `pipeline/raw/cmhc/`, and then `pipeline/cmhc.py`, which writes
`pipeline/cmhc/` (committed). `download.py` fetches three things. The first is the monthly
starts, completions and under-construction tables by census subdivision, from January 2021,
though March 2021 is not on CMHC's server. The second is the October Rental Market Survey
summary, by zone from 2010 and for the City from 2006, through the Housing Market Information
Portal's table export; this is the request that the `cmhc` R package makes. The third is CMHC's
2017 zone boundaries, from the bucket that package uses. The outputs are `starts_monthly.csv`
and `starts_annual.csv` (City of Toronto, by dwelling type from 2023), `rms_city.csv` and
`rms_zones.csv` (with CMHC's a-d quality grades), `zone_nbhd.csv` (each neighbourhood's 2021
renter households by zone) and `rms_nbhd.csv` (zone average rent and vacancy weighted by those
households).

The checks in `manifest.json` are that each month's figures add up to the year to date, that
later editions never revise them, that the 17 zones add up to the City's units exactly and to
its average rent within $3, and that 2020-2025 starts (119,597) match the units on City permits
issued in those years (116,521). The zone figures match CMHC's published 2025 Toronto tables.
One zone boundary moved: in 2012 about 2,800 units went from Scarborough East to Scarborough
Central, so before 2012 `rms_nbhd.csv` gives both zones' neighbourhoods their combined figure.
The script stops if the units show another move (`ZONE_MOVES` in `cmhc.py`).

For Housing Insights, `make housing-insights` runs `pipeline/housing_insights.py`, which writes
`web/public/housing.json` (committed) from the committed permits, City, CMHC and StatCan series
outputs and the households in the figures files. Those outputs are not make prerequisites,
because their rules would rerun the slow steps or a download. Instead, the script stops if one
is missing. It checks itself against the manifests: units created on permits issued
match `cma_check` each year, net units issued in 2016-2020 against the 2016-2021 change in
households match `census_check` (83,604, 48,090, r 0.901), and the 2025 RMS average rent is
$1,916.

## Getting around: Bike Share, ride-hail, subway delays, bicycle counters

Four City of Toronto Open Data packages, all published monthly, feed `/insights/transport/`.
Each script's docstring has the detail. These are the points that took finding:

- **Bike Share trips:** `bikeshare.py` (`make bikeshare`) reads one zip per year from 2017 on
  (`bike-share-toronto-ridership-data`), at 24 MB for 2017 and 90 to 390 MB from 2019. The
  files change layout from year to year: quarterly then monthly then one file a year, a zip
  inside the 2022 zip, five date formats (1/4/2017 is April 1 in one quarter's file and
  January 4 in the next), and July to December 2017 without station numbers. The script settles each
  file's date format by the months the file is named for, and stops if none fits. Trips under a
  minute, 148,440 of 44.3 million, are left out. The counts by station and month, 2 MB in all,
  are committed in `pipeline/bikeshare/`. Nothing needs the 1.8 GB again, because a year whose
  zip is not on disk keeps its rows. `make download` skips the zips (`download.ON_REQUEST`).
- **Where a station is:** The trip files have only a station's number and name. Current
  stations come from Bike Share's live list (GBFS). Of the removed stations, 88 are placed at
  the intersection in their name, using the City's intersection file, 11 are placed by hand
  (`bikeshare.HAND`) and 41 have no place. Those placed by hand include the Toronto Islands'
  seasonal docks, which leave the live list each winter. `stations.csv` is committed and keeps
  a removed station's last known place, so the list gets no worse as stations go. By year,
  98.1% to 100% of trips that start at a numbered station start at one with a place.
- **Members and casual riders:** From October 2021 the "Casual Member" label spreads until
  every trip of August to December 2023 carries it; the 2024 files, in a new layout, have 7% in
  January. `transport_insights.SPLIT_UNKNOWN` blanks the split for October 2021 to
  December 2023. The counts in `pipeline/bikeshare/` are as published.
- **Ride-hail:** `transport.py` reads the daily summary (`summary_stats.csv`) of trips that
  start or end in Toronto, from 2018 on, with fares, waits and active vehicles from 2020.
  May 2025 has days missing, so the page shows trips a day. The trip files, by hour and pickup and
  drop-off ward at 30 to 55 MB a year, and the vehicle-hours files, at 0.5 to 1.6 GB a year,
  are not used.
- **Subway delays:** `transport.py` reads one row per incident from 2014 on, in Excel files to
  2024 and a CSV from 2025. Of the incidents, 35% held a train (`Min Delay` above 0); the
  others are logged with no delay. Of all incidents, 1.8% are logged against two lines or none
  ("other").
- **Bicycle counters:** `transport.py` reads 26 sites, most installed since 2022 and most with
  gaps of months. Only four (Sherbourne at Gerrard and at Wellesley, Yonge at Bloor and
  at St Clair) have counted in both directions on 20 days or more of every month since April 2023.
  The series is the sum of those four, so that a new counter does not read as more cycling. It
  ends where they stop covering every month, which can be a month or two before the file does.

### Trees seen from the air (`tree_points.py`, `make tree-points`)

`topographic-mapping-physical-location-of-trees` is a shapefile of 1,249,665 points, 61 MB
zipped with an 835 MB attribute table. Each point has `DERIVED_HE`, its height in metres, and
41% also have `DERIVED_OW`, a public owner and the division that holds the land. The portal
says quarterly and the file is replaced quarterly, but every point's `LAST_GEOME` is January or
May 2021. It is one extraction; the readme gives no flight date. It is not a count of trees:
the Yonge-Bay Corridor has 3.6 points a hectare against 9.0 street trees. Its points per
hectare also follow the 2018 canopy at Spearman 0.95, so the page uses it for height and
ownership only. Left out are 163 points under 2 m, over 50 m or without a height, and 352
outside the neighbourhoods. The docstring has the owner groups.

### The TTC (`ttc.py`, `make ttc`)

- **Schedule:** `ttc-routes-and-schedules` holds only the current GTFS (29 MB), which is
  replaced with each board period. There is no archive on the portal, and the Mobility
  Database's history needs an account. `pipeline/ttc/service.csv` therefore keeps each period
  the script has seen, and it grows from November 1, 2026. A period's typical weekday is its
  first Wednesday with the services that most of its weekdays run, which passes over holidays.
  Its Saturday and Sunday are chosen the same way. A departure is a row of `stop_times.txt`
  where boarding is allowed, at a stop inside the neighbourhood: a route through it counts at
  every stop. Lines 5 and 6 are route type 0, with the streetcars.
- **Reach:** A DA's residents (2021) count as within reach when its centroid is within 400 m of
  a frequent stop, or within 800 m of a subway or LRT stop, as the crow flies. A frequent stop
  has 6 departures or more in every hour from 7:00 to 19:00 on the weekday. In the
  November 2026 schedule, 73.9% of the city's residents are within reach of a frequent stop
  and 31.7% of a subway or LRT stop.
- **Stations:** The schedule names Bloor (Line 1) and Yonge (Line 2), and Sheppard
  (Lines 1 and 4), separately; they are merged as Bloor-Yonge and Sheppard-Yonge.
- **Delays by station:** The log's station names are free text, cut to 22 characters, with
  lines and directions attached ("KENNEDY BD STATION (APPRO"). `ttc.norm` reduces them to the
  name, and `STATION_ALIASES` covers the renamed and shortened (Dundas is TMU, Eglinton West is
  Cedarvale, VMC). Of the delays, 95.8% match a station; the rest are Line 3's closed stations,
  stretches between stations and yards. Codes go to ten cause groups (`CAUSES`).

## Sixplex zoning (`sixplex.py`, `sixplex_insights.py`)

`make sixplex-data` runs `pipeline/sixplex.py`, which takes the Housing page's list of
houseplex projects (`pipeline/multiplex/projects.csv`, from `multiplex.py`) and counts the
homes they add by ward and month (`pipeline/sixplex/by_ward_month.csv`, with the wards'
outlines and arms in `wards.json`). `make sixplex` runs `pipeline/sixplex_insights.py`,
which writes the experiment's `web/public/sixplex.json` from that table alone. Its docstring
records the design. The multiplex part of the data refresh runs both after `multiplex.py`.

- **The headline carries the trend before the by-law on, fading.** The other wards gained on
  the eight by about 10% a quarter before the by-law. As a result, the comparison fixed in
  advance, that is, the groups' averages before and after, finds a loss that began before the
  by-law did, and it fails or is doubtful on two of its three placebos. `faded()` fits a line
  to the log of the groups' ratio over "before" and carries it on, with each step `PHI` times
  the last. `HALF_LIFE` (4 quarters) is an assumption, not an estimate; the page shows the band
  from stopping to never slowing. `Relabelled` refits the trend in every one of the 735,471
  relabellings for the range, which takes the script about 40 seconds. A straight line carried
  on has no floor, so its estimate grows with every quarter added; the fading one settles. On a
  small series the method is unstable: "new buildings only" gives x7.7.
- **One list of projects, two counts of homes.** `projects.csv` gives a building's size (a
  duplex made into a fourplex is 4). The experiment asks what was added, so a project's homes
  are the `DWELLING_UNITS_CREATED` on its building permit, which is 2 for that duplex. The
  count is taken from the permit of the application that creates the most, since companions
  repeat it. On the list, 65 projects state no units created and add nothing. The building's
  size is kept as a check (`building_homes`). Under the comparison fixed in advance it gives a
  much lower estimate, because it counts the homes that conversions already had, and
  conversions are most of the eight wards' projects.
- **The files keep each revision**, with its own application date and unit count. Each
  revision's change in units is dated by the revision; otherwise a 2024 fourplex revised to six
  in 2026 would put six homes before the by-law.
- **A permit's first row is not always its first application.** For some closed permits the
  files hold only a later revision, dated when the revision was applied for. Permit numbers run
  in order through a year, so those permits are dated where their number falls among the year's
  permits whose first application is in the files (`origins`). For nine in ten permits whose
  date is known, this dating is within half a day. On the list's projects it moves 2, because
  `multiplex.py` already takes the earliest date among an application's permits.
- **Wards are the permit's** (`WARD_GRID`, as in `multiplex.py`), so every project has one. The
  script stops if the ward file's names differ from `multiplex.py`'s.
- **Ward 23 is in neither group here**, though `multiplex.py`'s `sixplex_area` includes it,
  because it got six homes five months before the others.
- **Dropped applications**, that is, those refused, withdrawn or cancelled by `multiplex.py`'s
  status, are left out. Older ones have had longer to drop; `filed_homes` keeps them, for a
  check.
- **Two placebo series** come straight from the permit files: laneway and garden suites,
  and new detached houses.

## Fourplex zoning (`fourplex.py`, `fourplex_insights.py`)

`make fourplex-data` runs `pipeline/fourplex.py`, which places Toronto's municipal parcel
addresses (`ADDRESS_CLASS_DESC == "Land"`) and building permits in 2021 DAs and the 158
neighbourhoods (`places.py`). It also places them in the Chapter 10 low-rise residential zones
of Zoning By-law 569-2013 (`toronto_zoning_4326.gpkg`), which are `RD`, `RS`, `RT`, `RM`, `R`
or `other`. It then counts multiplex homes, on `multiplex.py`'s list and dated as `sixplex.py`
dates them, and the two placebo series from January 2019, and writes the counts to
`pipeline/fourplex/` (committed).

`make fourplex` runs `pipeline/fourplex_insights.py`, which writes `web/public/fourplex.json`.
Its docstring records the design chosen in the working session on December 1, 2026, before any
result was computed, and the design was committed together with the results. The `multiplex`
part of `data_refresh.py` runs both after `multiplex.py` and `sixplex.py`.

- **Why `ZN_ZONE`, not `UNITS`.** `Zoning Area - 4326.gpkg` reflects post-2023 rules: `RM`
  polygons whose earlier `u2` or `u3` unit caps were raised to four by By-law 474-2023 now
  carry `UNITS == 4.0`, whereas each lot's zone category (`RD`, `RS`, `RT`, `RM`, `R`) was
  not changed by the by-law.
- **Why rates per lot, not ratios.** Detached-only neighbourhoods often had zero multiplex
  homes before May 2023, so a ratio would divide by zero. Weighted by each neighbourhood's
  Chapter 10 parcel count $L_i$, linear least squares decomposes total Chapter 10 homes
  identically into `expected` (at $d = 0$) plus `extra` ($\hat{\beta} U Q_1$).
- **Why the baseline failed, and stays up.** Pre-by-law trends already differed: `yearearly`
  gives about three-fifths of the headline slope before either By-law 474-2023 or Bill 23.
  By-law 474-2023 also lifted unit and floor-space limits inside `R` and `RM`, alongside
  Bill 23's development-charge exemptions. The headline estimate of −499 homes is kept unchanged,
  alongside the zone-by-zone trajectories and the three catch-up fits. Baseline
  lot tables (`neighbourhoods.csv`, `wards.csv`) are held fixed when `data_refresh.py` calls
  `fourplex.py --refresh`.

## Forecast backtests

`make forecast` runs `pipeline/forecast/schools.py`, which makes one-year forecasts of each
school's Grade 3 and Grade 6 score, and `pipeline/forecast/value.py`, which makes five-year
forecasts of each neighbourhood's dwelling value against the City's. The shared fitting and
scoring are in `pipeline/forecast/fit.py`, which uses numpy, and LightGBM for boosting. The
targets, rungs, folds, predictors and the rule that picks a rung are in
`docs/forecast-spec.md`; the scores and predictions go to `pipeline/out/model/`.
`schools.py --holdout` scores 2024 to 2025 once, after the rung is chosen.

`make demography` runs `pipeline/demography.py`, which writes `pipeline/demography/nbhd.csv`
(committed) for the dwelling-value model's demographic, dwelling and previous-change rungs. By
neighbourhood, it holds population in ten-year age bands and by period of immigration from 2006
to 2021; dwellings by structure type, bedrooms and condition, and owners with a mortgage, from
2011 to 2021; and the owner-weighted average value of dwellings from 2006 to 2021, with the
City's in manifest.json. For the 2006 and 2011 NHS counts, run `pipeline/demography_ivt.py`
first, with pyivt, as for `nhs2011.py`. It checks itself against insights.json's age and
recent-immigrant shares.

`make trreb` runs `pipeline/trreb.py`, which reads TRREB's quarterly Community Housing Market
Reports for the City's three regions (`pipeline/raw/trreb_community`, Q4 2011 on). It writes
`pipeline/trreb/community.csv` (committed), with each community's sales, dollar volume, and
average and median sale price by quarter, for the dwelling-value model's market rungs. TRREB's
communities are the City's 140 neighbourhoods of before 2022, so `nbhd_map.csv` gives the
community holding each of the 158. Reading the reports is slow, so the page text is cached in
`pipeline/out/trreb_pages.json`.

`make price-insights` runs `pipeline/price_insights.py`, which writes
`web/public/prices.json` for the Sale Prices Insights page (`/insights/prices/`): each
community's sales and median sale price by quarter, the City's and each region's sales
and average sale price, and the 158 neighbourhoods' outlines with their community.

## Processing notes

- **Encoding:** the profile CSV is Latin-1, not UTF-8.
- **Layout:** long format, in which `C1_COUNT_TOTAL` is followed by its own `SYMBOL` column.
  Suppressed cells have a blank value and `SYMBOL = "x"`. Any non-numeric value (`..`, `x`,
  `F`, blank) is treated as null and flagged `sup_<measure> = true`.
- **Toronto filter:** the DA boundary file has no CSDUID column, so DAs are selected by
  `DAUID LIKE '3520%'` (Toronto CD). `build.py` checks that CD 3520 contains only CSD 3520005,
  and that DA populations sum to the CSD total, before continuing.
- **City-wide median** in `breaks.json` is the official CSD 3520005 value from the profile
  (`city_median`); `median_of_das` is the unweighted median of DA medians, for reference.
- **Breaks:** 6-class quantiles over the pooled 2016 and 2021 DA values, computed with
  `numpy.quantile(method="nearest")` so that each break is an actual DA value. The array is
  `[min, q1/6 … q5/6, max]`. There is one scale for both years, so a colour means the same
  dollars.
- **Change breaks:** fixed and symmetric around zero, at household ±$2k / $10k / $20k,
  individual ±$1k / $5k / $10k and percentile ±3 / 10 / 20 points. The middle class is "little
  or no change" because 2021 medians are rounded and 2016 medians are not.
- **2016 profile format** differs from 2021: UTF-8 with BOM, no DGUID, numeric GEO_LEVEL, DAUID
  in `GEO_CODE (POR)` and CSDUID + suffix in `ALT_GEO_CODE`, suppression markers (`x`, `F`)
  inline in the value column, and unrounded medians. Toronto's DAs are therefore exactly those
  with ALT_GEO_CODE starting 3520005.
- **Correspondence:** `DARELFLAG` 1 = same DA (same code, 100% of land), 3 = several 2021 DAs
  from one 2016 DA (each 2021 DA wholly inside it, checked), 4 = many-to-many. Only flag-1 DAs
  get 2016 values (`v16_*`, `p16_*`) in the 2021 tiles, and the browser computes the change
  from those values. Of the 2021 DAs, 3,606 have flag 1, 70 flag 3 and 67 flag 4.
- **Zeros that are not values:** where too few households answered, the 2016 profile and the
  2011 NHS publish 0 rather than a suppression marker, whereas 2021 uses `x` or `..`. These
  zeros appear as a median dwelling value, owner cost or rent of $0, or as an average household
  income of $0 beside a median in the tens of thousands (six 2016 DAs). No dollar figure here
  can be $0, so `measures.null_unpublished` nulls every one: 278, 278 and 1,288 DAs for value,
  owner cost and rent in 2016. It also nulls published percentages above 100, which are one
  2016 `owner30` of 150 and three 2011 `tenant30` of 111 to 120.

  Percentages for the same households (`owner30`, `tenant30`, `subsidized`) are kept on the DA
  maps as published, 0% included. This follows 2021, which also publishes 0% for many DAs whose
  median rent it suppresses. The neighbourhood figures leave those placeholders out
  (`insights.PLACEHOLDER_ZERO`), because a 0% beside a withheld median is not a value and,
  averaged in, it pulls a neighbourhood's share down.
- **City check:** `insights.check_city` aggregates every DA as one neighbourhood and prints a
  warning where the result is more than a point for rates, or 3% for dollars, from the city
  value StatCan publishes. A measure on the wrong base shows up there: the share of income from
  government transfers is weighted by the DAs' total income (households x average household
  income), not by people.
- **Zero class:** when a sixth or more of the pooled DA values are exactly 0, quantile
  breaks would repeat 0, so `build.class_breaks` makes 0 its own class and splits the
  positive values into fifths; `breaks.json` marks those measures `zero_class`.
- **Percentile rank** `pct_<measure>`: share of non-null DAs with an equal or lower value
  (`rank(method="max", pct=True) × 100`, rounded, floor 1).

- **Neighbourhood (`nbhd`):** DAs have no names, since the profile's GEO_NAME is the DAUID.
  Each DA gets the City of Toronto neighbourhood covering the largest share of its area, in an
  EPSG:2952 overlay. Of the 3,743 DAs, 3,703 are >= 95% inside one neighbourhood. For the 13
  that are < 90%, the runner-up is kept as `nbhd2` ("mostly X, partly Y").
- **Address search** (`search_index.py`): each official address point is placed in a DA by
  point-in-polygon against the StatCan DA boundaries. The browser matches only exact official
  addresses (number + street, with common abbreviations) and never interpolates. The same
  address string in two former municipalities stays as separate records, and the user picks
  one. There are 3 addresses with points in two DAs within one former municipality, and those
  show both. Intersections, excluding overpass and underpass pseudo-intersections, keep every
  DA within 15 m. Of these, 9,210 resolve to one DA, and 19,594 sit on a DA boundary and show
  all of them.
- **Test:** `npm test` decodes 20,000 random address records with the browser code and
  checks each lands in the pipeline's DA, with and without the former municipality.

## Adding a measure

1. Find the characteristic in both profiles, where the first geography in each CSV lists them
   all, and add it to `CHARS_2021` and `CHARS_2016` in `measures.py` by both ID and name. Both
   must match, since some names repeat: 2021 has "Government transfers (%)" for both 2020 and
   2019 income. A share computed from counts goes in `SHARES`.
2. Add it to `MEASURES` (unit, histogram widths, change breaks) and, if it refers to
   the income year (2015, 2020) rather than the census year, to `INCOME_DATED`.
3. Add it to `MEASURES` in `web/src/main.js` and to the menu in `web/index.html`.
4. `make data`. The cached extracts in `pipeline/out/` are re-streamed automatically
   when they lack a characteristic. Check the class counts that `build.py` prints.

A measure adds one JSON file per census to `web/public/data/figures/`, about 20–25 KB
compressed for 2021, and nothing to the tiles, which carry only DA numbers. The browser fetches
only the tiles in view. `npm run build` (`scripts/check-size.mjs`) budgets the 2021 tile set at
its heaviest zoom level, which is the most any view could need, and fails above 2 MB. The tile
set was 1.76 MB with 27 measures in the tiles, and a few hundred KB without them. The tiles are
built with `--no-tile-size-limit`, because under tippecanoe's default 500 KB limit, 27 measures
in the tiles made it drop about 1,500 of the 3,743 DAs at zooms 9 and 10.

## Row counts (2026-10-26 build; characteristics as of 2026-10-27)

| | rows |
|---|---|
| Profile CSV data rows scanned | 55,503,576 |
| Rows kept (CD 3520 DAs + CSD, 13 characteristics) | 67,392 (22,464 with the first 6) |
| Toronto DAs in boundary file / in profile | 3,743 / 3,743 |
| DAs with suppressed income (all four measures together) | 68 |
| DAs with suppressed household count | 9 |
| Population: sum of DAs = CSD 3520005 | 2,794,356 |
| City address points / inside a Toronto DA | 525,377 / 525,375 |
| Address records in `search.json` (distinct strings) | 523,984 (522,235) |
| Intersections kept / one DA / on a boundary | 28,804 / 9,210 / 19,594 |
| 2016 profile data rows scanned / kept | 46,706,142 / 48,152 |
| 2016 Toronto DAs (profile = boundary = correspondence) | 3,702 |
| 2016 population: sum of DAs = CSD 3520005 | 2,731,571 |
| 2016 DAs suppressed (household / individual measures) | 23 / 66 |
| DAs with a change value (household / individual) | 3,534 / 3,526 |
| DAs not compared: boundary changed / not published | 137 / 72–80 |

The matched characteristics are in `CHARS_2021` (by `CHARACTERISTIC_ID`) and `CHARS_2016` (by
Member ID) in `measures.py`. The 2021 DAs suppressed per measure number 68 for the median
incomes, 100 for average household income, the transfers share and shelter costs, 81 for LIM-AT
and 16 for tenure. In 2016 they number 23 / 66 (household / individual medians), 87, 66, 66,
19, 87.

## Outputs: tiles and figure files

The tiles (`toronto_da.pmtiles`, `toronto_da_2016.pmtiles`, layer `da`) carry one
property, `dauid`, which is also the feature id. The figures live in
`web/public/data/figures/<2021|2016>/`, and every file lists the DAs in the same order:

- `common.json`: `dauid`, `nbhd`, `nbhd_id`, `nbhd2`, `pop21` (or `pop16`), `hh`, `rel`
  (2021: the correspondence flag, 1 = same boundary as 2016; 2016: 1 if unchanged in 2021).
- `<measure>.json`: `v` (dollars as whole numbers, rates with one decimal; null where
  suppressed), `pct` (percentile, 1–100) and, for 2021 DAs with `rel` = 1, `v16` and
  `p16` (the 2016 value and percentile).

`pipeline/out/toronto_da.geojson` and `toronto_da_2016.geojson` keep every property in one
place for `refresh.py` to read: the measures, `pct_<measure>`, `v16_<measure>`, `p16_<measure>`
and the common fields listed above.

## Installing tippecanoe

Windows has no native build, so use WSL. In an admin PowerShell, run `wsl --install -d Ubuntu`
and reboot. Then, in Ubuntu:

```sh
sudo apt update && sudo apt install -y build-essential libsqlite3-dev zlib1g-dev make git python3-venv
git clone https://github.com/felt/tippecanoe && cd tippecanoe && make -j && sudo make install
tippecanoe --version   # needs >= 2.17 for direct .pmtiles output
```

macOS: `brew install tippecanoe`.
