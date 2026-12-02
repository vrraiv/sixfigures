# Rebuild everything from raw downloads:  make data
# Run from WSL/Linux/macOS (tippecanoe has no native Windows build).
PYTHON ?= python3
# pipeline/nhs2011.py and profile2006.py need pyivt and pyarrow (`make pyivt`, which has
# wheels for Windows too). Their output is kept in the repository (pipeline/extracts), so
# that is needed only to add a characteristic to it.

RAW       := pipeline/raw
GEOJSON   := pipeline/out/toronto_da.geojson
GEOJSON16 := pipeline/out/toronto_da_2016.geojson
# geometry-only copies the tiles are cut from; the figures go to web/public/data/figures
GEOM      := pipeline/out/toronto_da_geom.geojson
GEOM16    := pipeline/out/toronto_da_2016_geom.geojson
GEOM11    := pipeline/out/toronto_da_2011_geom.geojson
FIGURES   := web/public/data/figures/2021/common.json
FIGURES11 := web/public/data/figures/2011/common.json
PMTILES   := web/public/toronto_da.pmtiles
PMTILES16 := web/public/toronto_da_2016.pmtiles
PMTILES11 := web/public/toronto_da_2011.pmtiles
BREAKS    := web/public/breaks.json
BREAKS11  := web/public/breaks_2011.json
INSIGHTS  := web/public/insights.json
SEARCH    := web/public/search.json
OVERLAYS  := web/public/overlays.pmtiles
BASEMAP   := web/public/basemap.pmtiles
CORR      := $(RAW)/2021_92-156-X_DALand_ADsup.zip
STATCAN   := $(RAW)/98-401-X2021006_Ontario_eng_CSV.zip $(RAW)/lda_000b21a_e.zip \
             $(RAW)/98-401-X2016044_ONTARIO_eng_CSV.zip $(RAW)/lda_000b16a_e.zip $(CORR)
# 2011: the DA profile zip holds one CSV per province (Deflate64: unzip, not Python)
PROFILE11 := $(RAW)/98-316-XWE2011001-1501-ONT.csv
STATCAN11 := $(PROFILE11) $(RAW)/gda_000b11a_e.zip $(RAW)/2016_92-156_DALand_ADsup_csv.zip
# the NHS (2011 long form) DA table, a Beyond 20/20 file, and Toronto's rows of it
NHSIVT11  := $(RAW)/NHSprofile_Can_PR_CD_CSD_DA.IVT
NHS11     := pipeline/extracts/toronto_nhs_2011.csv
# 2006 Census DA profile (Beyond 20/20) and Toronto's rows of it (census2006.py
# places them in neighbourhoods)
PROFILEIVT06 := $(RAW)/94-581-XCB2006002.IVT
PROFILE06    := pipeline/extracts/toronto_profile_2006.csv
TORONTO   := $(RAW)/toronto_neighbourhoods_4326.geojson $(RAW)/toronto_address_points_4326.csv \
             $(RAW)/toronto_intersections_4326.csv $(RAW)/toronto_wards_4326.geojson

# City building permits, and their units by neighbourhood and year (a model input,
# not part of the site)
PERMITRAW := $(RAW)/toronto_permits_cleared_2000_2016.csv $(RAW)/toronto_permits_cleared_2017.csv \
             $(RAW)/toronto_permits_active.csv
PERMITS   := pipeline/permits/by_nbhd.csv

.PHONY: data download tiles search overlays basemap deps clean cpi breaks permits test extracts from-extracts pyivt

# The pyivt that nhs2011.py, profile2006.py and demography_ivt.py need (pinned: its export
# interface changes between releases).
pyivt:
	$(PYTHON) -m pip install -r pipeline/requirements-ivt.txt

# The pipeline's own tests (clean-up rules, neighbourhood aggregation) and the site's, which
# include the checks on the committed figures (scripts/data-invariants.test.mjs).
test:
	$(PYTHON) -m unittest discover -s pipeline/tests
	npm test

# Toronto's rows of the Statistics Canada tables, kept in the repository (pipeline/extracts.py).
# On the machine that has them in pipeline/out/, this copies them to pipeline/extracts/ and loads
# each as the rebuild will; then commit that directory.
extracts:
	$(PYTHON) pipeline/extracts.py

# What a fresh checkout can rebuild with no raw Statistics Canada file, no boundary file, no
# pyivt and no tippecanoe: the neighbourhood figures (insights.json) from the extracts, then the
# Data Explorer's and Neighbourhood Explorer's files from those. The one download is the City's
# neighbourhood outlines, which a script can fetch. (The DA figures, breaks and tiles still take
# `make data`, which needs the boundary files.)
from-extracts:
	$(PYTHON) pipeline/download.py --toronto toronto_neighbourhoods_4326.geojson
	$(PYTHON) pipeline/insights.py
	$(PYTHON) pipeline/explorer_data.py
	$(PYTHON) pipeline/affinity.py

data: $(PMTILES) $(PMTILES16) $(PMTILES11) $(SEARCH) $(OVERLAYS) $(INSIGHTS) web/public/explorer/catalogue.json web/public/neighbourhoods.json

# The exact versions that built the committed data (pipeline/requirements.lock: pip freeze on the
# PC); requirements.txt lists the direct dependencies with their lower bounds.
deps:
	$(PYTHON) -m pip install -r pipeline/requirements.lock

download:
	$(PYTHON) pipeline/download.py

$(STATCAN) $(TORONTO) $(RAW)/98-316-XWE2011001-1501.zip $(RAW)/gda_000b11a_e.zip \
$(RAW)/2016_92-156_DALand_ADsup_csv.zip $(NHSIVT11) $(PERMITRAW):
	$(PYTHON) pipeline/download.py

# The two pyivt extracts are kept in the repository and rebuilt only when missing: a change to
# measures.py doesn't date them (census2011.py and census2006.py say so if one lacks a
# characteristic), and a checkout without the Beyond 20/20 tables or pyivt still builds.
# One still in pipeline/out/ from before they were kept here is copied across.
$(NHS11): $(if $(wildcard $(NHS11) pipeline/out/$(notdir $(NHS11))),,$(NHSIVT11))
	@if [ -f pipeline/out/$(@F) ]; then mkdir -p $(@D) && cp -p pipeline/out/$(@F) $@ && echo "copied pipeline/out/$(@F) to $@"; \
	else $(PYTHON) pipeline/nhs2011.py; fi

$(PROFILEIVT06):
	$(PYTHON) pipeline/download.py

$(PROFILE06): $(if $(wildcard $(PROFILE06) pipeline/out/$(notdir $(PROFILE06))),,$(PROFILEIVT06))
	@if [ -f pipeline/out/$(@F) ]; then mkdir -p $(@D) && cp -p pipeline/out/$(@F) $@ && echo "copied pipeline/out/$(@F) to $@"; \
	else $(PYTHON) pipeline/profile2006.py; fi

$(PROFILE11): $(RAW)/98-316-XWE2011001-1501.zip
	unzip -o -q $< '*-ONT.csv' -d $(RAW)
	touch $@

# 2011 Census (short form) and NHS (long form) on 2011 DAs, for the /2011/ page;
# its colour classes come from breaks.json.
$(GEOM11) $(FIGURES11) $(BREAKS11) &: $(STATCAN11) $(NHS11) $(BREAKS) $(RAW)/toronto_neighbourhoods_4326.geojson \
                                      pipeline/census2011.py pipeline/measures.py pipeline/figures.py
	$(PYTHON) pipeline/census2011.py

# The Insights page: the 158 neighbourhoods in each census, from the DAs (the profile
# extracts in pipeline/out, the figures files' neighbourhood assignment, the city values).
$(INSIGHTS): $(FIGURES) $(FIGURES11) $(BREAKS) $(BREAKS11) $(NHS11) pipeline/insights.py pipeline/measures.py pipeline/cpi.json \
             pipeline/school_insights.py
	$(PYTHON) pipeline/insights.py

permits: $(PERMITS)

# Units created and lost on permits, placed by address in 2021 DAs and the
# figures files' neighbourhoods; checked against census household change
$(PERMITS): $(PERMITRAW) $(RAW)/toronto_address_points_4326.csv $(RAW)/lda_000b21a_e.zip $(FIGURES) $(FIGURES11) \
            pipeline/permits.py
	$(PYTHON) pipeline/permits.py

# Houseplexes of three to six units on building permits (applications since 2017), by month,
# ward and neighbourhood: the Housing page's multiplex section
MULTIPLEX := pipeline/multiplex/projects.csv
.PHONY: multiplex
multiplex: $(MULTIPLEX)

$(MULTIPLEX): $(RAW)/toronto_permits_cleared_2017.csv $(RAW)/toronto_permits_active.csv \
              $(RAW)/toronto_address_points_4326.csv pipeline/multiplex.py pipeline/places.py
	$(PYTHON) pipeline/multiplex.py

# build.py also applies cpi.json and writes the CSVs, but a change to those alone
# only needs `make breaks`, not a rebuild of the GeoJSON and tiles.
$(GEOJSON) $(GEOJSON16) $(GEOM) $(GEOM16) $(BREAKS) $(FIGURES) &: $(STATCAN) $(RAW)/toronto_neighbourhoods_4326.geojson \
                                     pipeline/build.py pipeline/census2016.py pipeline/distributions.py \
                                     pipeline/measures.py pipeline/figures.py
	$(PYTHON) pipeline/build.py

# Refresh the CPI from StatCan's Web Data Service, then re-apply it (and the
# histograms and CSV downloads) from pipeline/out without the raw downloads.
cpi:
	$(PYTHON) pipeline/cpi.py
	$(PYTHON) pipeline/refresh.py

breaks:
	$(PYTHON) pipeline/refresh.py

tiles: $(PMTILES) $(PMTILES16) $(PMTILES11)

$(PMTILES): $(GEOM)
$(PMTILES16): $(GEOM16)
$(PMTILES11): $(GEOM11)
# No tile size limit: with one, tippecanoe drops DAs from the whole-city view
# rather than exceed 500 KB a tile. scripts/check-size.mjs budgets the result.
$(PMTILES) $(PMTILES16) $(PMTILES11):
	@command -v tippecanoe >/dev/null || { echo "tippecanoe not found; see pipeline/README.md"; exit 1; }
	tippecanoe -o $@ -l da -zg --no-tile-size-limit --force $<
	@ls -l $@

# Neighbourhood, ward and (if lfsa000b21a_e.zip was downloaded) FSA outlines and
# labels, one tile layer per GeoJSON that overlays.py writes.
overlays: $(OVERLAYS)

$(OVERLAYS): $(RAW)/toronto_neighbourhoods_4326.geojson $(RAW)/toronto_wards_4326.geojson              $(wildcard $(RAW)/lfsa000b21a_e.zip) pipeline/overlays.py
	$(PYTHON) pipeline/overlays.py
	@command -v tippecanoe >/dev/null || { echo "tippecanoe not found; see pipeline/README.md"; exit 1; }
	tippecanoe -q -o $@ -Z9 -z14 -r1 --no-tile-size-limit --detect-shared-borders --force 	  $$(for f in pipeline/out/overlays/*.geojson; do printf -- '-L %s:%s ' "$$(basename $$f .geojson)" "$$f"; done)
	@ls -l $@

# The street map under the census maps: a Toronto cut of the Protomaps basemap, fetched over
# the network and committed. Not part of `data`: it is redone when the streets should be
# refreshed (delete the file, or change the script), not with each census.
basemap: $(BASEMAP)

$(BASEMAP): pipeline/basemap.py
	$(PYTHON) pipeline/basemap.py
	@ls -l $@

search: $(SEARCH)

$(SEARCH): $(RAW)/lda_000b21a_e.zip $(RAW)/lda_000b16a_e.zip $(CORR) \
           $(RAW)/toronto_address_points_4326.csv $(RAW)/toronto_intersections_4326.csv \
           pipeline/search_index.py
	$(PYTHON) pipeline/search_index.py

# City housing stock and pipeline by neighbourhood (model inputs, not part of the
# site): apartment registrations, rental demolitions, development applications,
# the affordable rental pipeline
CITYRAW := $(RAW)/toronto_apartment_buildings.csv $(RAW)/toronto_rental_demolition.csv \
           $(RAW)/toronto_development_applications.csv $(RAW)/toronto_affordable_pipeline_4326.csv
CITY    := pipeline/city/manifest.json
.PHONY: city

city: $(CITY)

$(CITYRAW):
	$(PYTHON) pipeline/download.py

$(CITY): $(CITYRAW) $(RAW)/toronto_address_points_4326.csv $(RAW)/lda_000b21a_e.zip $(FIGURES) pipeline/city_layers.py
	$(PYTHON) pipeline/city_layers.py

# School test results by school and neighbourhood (a model input), and the School Insights
# page's schools.json. They read the committed 2021 figures files and insights.json without
# rebuilding them.
SCHOOLRAW := $(addprefix $(RAW)/schools/sif_,2017_18.xlsx 2018_19.xlsx 2019_20.xlsx 2020_21.xlsx \
             2021_22.xlsx 2022_23.xlsx 2023_24.xlsx 2024_25.xlsx)
SCHOOLS   := pipeline/schools/manifest.json
SCHOOLINS := web/public/schools.json
.PHONY: schools school-insights housing-insights

schools: $(SCHOOLS)

school-insights: $(SCHOOLINS)

$(SCHOOLRAW):
	$(PYTHON) pipeline/download.py

$(SCHOOLS): $(SCHOOLRAW) $(RAW)/lda_000b21a_e.zip pipeline/schools.py
	$(PYTHON) pipeline/schools.py

$(SCHOOLINS): $(SCHOOLS) $(RAW)/toronto_neighbourhoods_4326.geojson pipeline/school_insights.py
	$(PYTHON) pipeline/school_insights.py

# The Housing Insights page's housing.json, from the committed permits, City, CMHC and
# StatCan outputs.
HOUSINGINS := web/public/housing.json
housing-insights: $(HOUSINGINS)

# Its inputs aren't prerequisites: they are committed, and their own rules would rerun
# build.py, permits.py, city_layers.py or a CMHC download. The script stops if one is missing.
$(HOUSINGINS): pipeline/housing_insights.py pipeline/school_insights.py
	$(PYTHON) pipeline/housing_insights.py

# The Sale Prices Insights page's prices.json, from the committed TRREB community figures
# (make trreb). The script stops if they are missing.
PRICEINS := web/public/prices.json
.PHONY: price-insights
price-insights: $(PRICEINS)

$(PRICEINS): pipeline/price_insights.py pipeline/housing_insights.py pipeline/school_insights.py
	$(PYTHON) pipeline/price_insights.py

# The Sixplex zoning experiment (Experiments). `make sixplex-data` counts the homes proposed in
# multiplex projects by ward and month, from `make multiplex`'s list of projects, the City's
# permit files and its wards (pipeline/sixplex/, committed); `make sixplex` writes the page's
# sixplex.json from that table, with no raw file. Its inputs aren't prerequisites, as for the
# other pages. `make refresh-multiplex` does all of it with fresh files.
SIXPLEX := web/public/sixplex.json
.PHONY: sixplex sixplex-data
sixplex-data: $(PERMITRAW) $(RAW)/toronto_wards_4326.geojson pipeline/multiplex/projects.csv
	$(PYTHON) pipeline/sixplex.py

sixplex: $(SIXPLEX)

$(SIXPLEX): pipeline/sixplex_insights.py pipeline/sixplex/by_ward_month.csv pipeline/sixplex/wards.json
	$(PYTHON) pipeline/sixplex_insights.py

# The Fourplex zoning experiment (Experiments). `make fourplex-data` places residential parcel
# addresses and permits in Zoning By-law 569-2013's Chapter 10 zones, neighbourhoods and wards
# (pipeline/fourplex/, committed); `make fourplex` writes web/public/fourplex.json from those
# tables. `make refresh-multiplex` refreshes it alongside multiplexes and sixplexes.
FOURPLEX := web/public/fourplex.json
.PHONY: fourplex fourplex-data
fourplex-data: $(PERMITRAW) $(RAW)/toronto_address_points_4326.csv $(RAW)/toronto_zoning_4326.gpkg \
               $(RAW)/toronto_wards_4326.geojson $(INSIGHTS) pipeline/multiplex/projects.csv
	$(PYTHON) pipeline/fourplex.py

fourplex: $(FOURPLEX)

$(FOURPLEX): pipeline/fourplex_insights.py pipeline/school_insights.py \
             pipeline/fourplex/neighbourhoods.csv pipeline/fourplex/wards.csv \
             pipeline/fourplex/by_zone_month.csv pipeline/fourplex/by_nbhd_month.csv pipeline/fourplex/by_ward_month.csv
	$(PYTHON) pipeline/fourplex_insights.py

# 2006 Census on the 158 neighbourhoods (a model input). insights.py adds its comparable
# measures to insights.json; since this reads insights.json, its output isn't a prerequisite
# there (a cycle): after `make census2006`, run `python pipeline/insights.py`. The
# profile extract ($(PROFILE06)) isn't a prerequisite, so this never needs pyivt.
CENSUS06 := pipeline/census/manifest.json
.PHONY: census2006

census2006: $(CENSUS06)

$(RAW)/gda_000a06a_e.zip $(RAW)/2011_92-156_DALand_ADsup_txt.zip:
	$(PYTHON) pipeline/download.py

$(CENSUS06): $(RAW)/gda_000a06a_e.zip $(RAW)/2011_92-156_DALand_ADsup_txt.zip $(RAW)/toronto_neighbourhoods_4326.geojson \
             $(FIGURES11) $(INSIGHTS) pipeline/census2006.py pipeline/insights.py
	$(PYTHON) pipeline/census2006.py

# CMHC starts, completions and under construction for the City, and the Rental Market
# Survey by zone (model inputs, not part of the site). `download.py --cmhc` fetches new
# editions each run, so `make cmhc` always runs.
.PHONY: cmhc

cmhc: $(GEOM)
	$(PYTHON) pipeline/download.py --cmhc
	$(PYTHON) pipeline/cmhc.py

# Age groups and period of immigration by neighbourhood (a model input):
# pipeline/demography/nbhd.csv. The 2006 and 2011 NHS counts come from the Beyond 20/20
# tables via pyivt, as for nhs2011.py: run `$(PYTHON) pipeline/demography_ivt.py` first.
.PHONY: demography

demography:
	$(PYTHON) pipeline/demography.py

# TRREB sale prices by community (a model input): pipeline/trreb/community.csv, from
# the quarterly Community Housing Market Reports in pipeline/raw/trreb_community.
.PHONY: trreb

trreb:
	$(PYTHON) pipeline/trreb.py

# The forecast backtests (docs/forecast-spec.md): scores and predictions in
# pipeline/out/model/. Their inputs are committed; the scripts stop if one is missing.
# The schools holdout was spent on 2026-11-03, so it is always scored now; --live
# checks the frozen forecasts in pipeline/model/ and never overwrites them.
.PHONY: forecast forecast-pages eqao

forecast:
	$(PYTHON) pipeline/forecast/schools.py --holdout --live
	$(PYTHON) pipeline/forecast/value.py

# The Forecasts pages' forecasts.json, from the model outputs (make forecast).
forecast-pages:
	$(PYTHON) pipeline/forecast_pages.py

# EQAO's 2025-26 school results for the schools forecast (the zips are downloaded by
# hand: see pipeline/eqao.py). Run before make forecast.
eqao:
	$(PYTHON) pipeline/eqao.py

# Neighbourhood layers (exploratory model inputs, not yet on the site), each placed
# with pipeline/places.py and written with its checks to pipeline/<layer>/manifest.json.
# Their raw files come from `make download`; each script stops if one is missing.
#   crime      police crime, shootings, homicides and KSI collisions by neighbourhood
#              and year, checked against the police's Neighbourhood Crime Rates
#   health     CIMD 2021 by DA and neighbourhood, DineSafe by neighbourhood (ON-Marg
#              is computed but kept in pipeline/out/ for its licence)
#   rentals    Inside Airbnb listings by snapshot and neighbourhood; City short-term rental
#              registrations by ward and neighbourhood against the latest snapshot
#   elections  the 2022 mayoral election and 2023 by-election by voting subdivision,
#              2021 DA and neighbourhood (special polls allocated within the ward)
#   trees      street trees, 2018 canopy share and Landsat summer surface temperature by
#              DA and neighbourhood (trees.py fetches and caches its Landsat windows from
#              Planetary Computer in pipeline/raw/landsat/)
LAYERS := crime health rentals elections trees
.PHONY: layers $(LAYERS)

layers: $(LAYERS)

$(LAYERS):
	$(PYTHON) pipeline/$@.py

# The Safety Insights page's safety.json, from pipeline/crime/ (make crime) and the other
# committed neighbourhood layers (schools.json, prices.json, pipeline/trees, elections, rentals).
.PHONY: safety
safety:
	$(PYTHON) pipeline/safety_insights.py

# The City's tree points from aerial LiDAR, by neighbourhood (pipeline/treepoints/): how tall
# the trees are and whose land they are on. Then `make trees-page`.
.PHONY: tree-points
tree-points:
	$(PYTHON) pipeline/download.py --toronto toronto_topo_trees.zip
	$(PYTHON) pipeline/tree_points.py

# The street-tree figures alone, from a newer copy of the City's inventory: canopy and heat in
# pipeline/trees/ are left as they are (the quarterly refresh runs this). Then `make trees-page`.
.PHONY: street-trees
street-trees:
	$(PYTHON) pipeline/download.py --toronto toronto_street_trees_4326.csv --fresh
	$(PYTHON) pipeline/trees.py --street-trees

# Canopy change 2008 to 2018 alone (pipeline/trees/canopy_change_nbhd.csv), without the canopy and
# Landsat steps of `make trees`.
.PHONY: canopy-change
canopy-change:
	$(PYTHON) pipeline/trees.py --canopy-change

# The Trees and Heat page's trees.json, from pipeline/trees/ (make trees) and the layers
# safety.json correlates with, plus pipeline/crime/rates.csv.
.PHONY: trees-page
trees-page:
	$(PYTHON) pipeline/trees_insights.py

# The kinds of neighbourhood are locked in pipeline/kinds/ (kinds.py). `make kinds` reports how
# they hold on today's figures and writes nothing; `make kinds-recut` cuts them again, after the
# next census is fully out, and empties their names for writing anew.
.PHONY: kinds kinds-recut
kinds:
	$(PYTHON) pipeline/kinds.py

kinds-recut:
	$(PYTHON) pipeline/kinds.py --recut

# Getting around. `make bikeshare` fetches Bike Share's trip files (a year each, 1.8 GB in all;
# a year already in pipeline/raw is kept, so delete the current year's to refresh it) and counts
# them by station and month into pipeline/bikeshare/. `make transport` does the same for the
# ride-hail summary, subway delays and bicycle counters, into pipeline/transport/. Both are
# committed; `make transport-page` writes the page's transport.json from them, on any checkout.
# (All of it for the latest months: `make refresh-transport`.)
# `make ttc` reads the TTC's current schedule (GTFS) and the subway delays: service by
# neighbourhood, adding the schedule's period to pipeline/ttc/service.csv, and delays by
# station and cause.
.PHONY: bikeshare transport ttc transport-page refresh-transport
bikeshare:
	$(PYTHON) pipeline/download.py --toronto $(foreach y,2017 2018 2019 2020 2021 2022 2023 2024 2025 2026,toronto_bikeshare_$(y).zip) toronto_intersections_4326.csv toronto_neighbourhoods_4326.geojson
	$(PYTHON) pipeline/bikeshare.py

transport:
	$(PYTHON) pipeline/download.py --toronto toronto_ptc_summary.csv toronto_bicycle_counters_daily.csv toronto_bicycle_counters_locations.csv toronto_subway_delays_2014_2017a.xlsx toronto_subway_delays_2017b.xlsx $(foreach y,2018 2019 2020 2021 2022 2023 2024,toronto_subway_delays_$(y).xlsx) toronto_subway_delays_2025.csv
	$(PYTHON) pipeline/transport.py

ttc: transport
	$(PYTHON) pipeline/download.py --toronto toronto_ttc_gtfs.zip
	$(PYTHON) pipeline/ttc.py

transport-page:
	$(PYTHON) pipeline/transport_insights.py

refresh-transport:
	$(PYTHON) pipeline/data_refresh.py transport

# The Data Explorer's catalogue and per-source data (web/public/explorer/), from the pages'
# JSON files and pipeline/elections and pipeline/rentals. Run after any of them is rebuilt.
.PHONY: explorer
explorer:
	$(PYTHON) pipeline/explorer_data.py

# The same two files as targets, so that `make data` doesn't leave them behind the neighbourhood
# figures it has just rebuilt (`make explorer` and `make neighbourhoods` run them regardless).
EXPLORER       := web/public/explorer/catalogue.json
NEIGHBOURHOODS := web/public/neighbourhoods.json
$(EXPLORER): $(INSIGHTS) web/public/safety.json web/public/schools.json web/public/prices.json web/public/housing.json              web/public/trees.json web/public/transport.json pipeline/elections/by_nbhd.csv pipeline/rentals/by_nbhd.csv web/src/catalogue.js              pipeline/explorer_data.py
	$(PYTHON) pipeline/explorer_data.py
$(NEIGHBOURHOODS): $(EXPLORER) pipeline/affinity.py pipeline/kinds/kinds.csv pipeline/kinds/grouped.csv pipeline/kinds/names.json
	$(PYTHON) pipeline/affinity.py

# The Neighbourhood Explorer's neighbourhoods.json: percentile ranks by theme and the kinds of
# neighbourhood, from the Data Explorer's files. Run after `make explorer`.
.PHONY: neighbourhoods
neighbourhoods:
	$(PYTHON) pipeline/affinity.py

# Scheduled refreshes (docs/data-catalogue.md): download what's new from the scripted sources,
# rebuild only the pages whose inputs changed. .github/workflows/data-refresh.yml runs the same
# script on a schedule and opens a pull request.
#   refresh-quarterly  TRREB's latest quarter, Inside Airbnb's latest scrape, the City's street trees and tree points
#   refresh-safety     the police's crime files and KSI collisions (March, once the year is complete)
#   refresh-housing    permits, the City's housing files, CMHC and the StatCan series (March)
#   refresh-multiplex  houseplexes on building permits, to the last whole month (monthly, the 18th)
#   publish-inputs     upload the StatCan files housing needs to the pipeline-inputs release, for
#                      the workflow (once; scripts/publish-inputs.sh)
.PHONY: refresh-quarterly refresh-safety refresh-housing refresh-multiplex publish-inputs
refresh-quarterly:
	$(PYTHON) pipeline/data_refresh.py prices rentals trees

refresh-safety:
	$(PYTHON) pipeline/data_refresh.py safety

refresh-housing:
	$(PYTHON) pipeline/data_refresh.py housing

refresh-multiplex:
	$(PYTHON) pipeline/data_refresh.py multiplex

publish-inputs:
	bash scripts/publish-inputs.sh

clean:
	rm -rf pipeline/out
