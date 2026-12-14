# Six Figures

*Toronto, mapped by its data.* Live site at https://sixfigures.vikramrai.com/.

## About

Six Figures brings together open data about the City of Toronto and its 158
neighbourhoods, and sets it side by side so it can be compared.

A great deal is published about Toronto: the census every five years, school test
results, home sale prices, new construction (multiplexes among it) and rents, crime and road
safety, the tree
canopy and summer heat, Bike Share, the TTC and ride-hail trips, elections. But it comes from
many different organizations, in
different formats, on different maps and at different times. That makes simple questions
hard to answer: how do a neighbourhood's incomes compare with its school results? Which
parts of the city have the least tree cover and the hottest summer ground? How has a
place changed over fifteen years, and which other neighbourhoods is it most like?

This site does the gathering. Every source is placed on the same neighbourhood boundaries, and
the census also on small areas of a few hundred people each, so that any measure can be mapped,
ranked and set against any other. On the site you can:

- **Explore the map** of income and housing from the latest census, a few blocks at a
  time, and look up your own address.
- **Read about one topic** – the census, schools, housing, sale prices, safety, trees and heat,
  or getting around – through maps, rankings, trends, and how it relates to everything else.
- **Compare any measures** in the Data Explorer: choose up to three and see how they line
  up across the city and over time.
- **Find a neighbourhood's closest matches** in the Neighbourhood Explorer: which
  neighbourhoods are most and least alike, theme by theme, how that has changed since
  2006, and which of nine kinds of neighbourhood each one is.
- **Look up one neighbourhood:** each of the 158 has its own page of figures, `/n/<name>/`,
  listed A–Z at `/n/`.
- **Follow the experiments**, which test how much the data can be made to say: forecasts of
  school results and home values, and studies of what Toronto's fourplex and sixplex zoning
  changes have done, each published with its range and its own errors.

Everything comes from public sources, credited on each page and listed in the
[data catalogue](docs/data-catalogue.md). The figures can be downloaded, and the code that
produces them is in this repository, so anyone can check the work or build on it. The
site is refreshed as new data is released.

It is an independent project, not affiliated with the City of Toronto or any of the
organizations whose data it uses, and nothing on it is advice. Any views expressed, or
errors within, are those of the author and the author alone.

## Details

The landing page, `/`, says what the site is and how to get around it: an address box that
opens the census map at that address, a small map of the neighbourhoods by 2021 household
income on which each neighbourhood links to the census map there, three ways in, and a card for
every link in the header with a line on what it is for. `/about/` goes further, covering how to
read the maps, where each topic's data comes from and what to keep in mind.

The census map, `/census/`, is an interactive choropleth of income, low income and housing
across the City of Toronto's dissemination areas (DAs) in the 2016 and 2021 censuses, and the
change between them. Hover for values, click for detail, or search for a Toronto address,
intersection or neighbourhood to jump there. Around it are pages on schools, housing, sale
prices, safety and trees by neighbourhood, two explorers that work across all of them, and
experiments, that is, forecasts and studies of fourplex and sixplex zoning. The map was at `/`
until the landing page took that address. The landing page sends old map links, such as
`/#m=rent&y=2021`, on to `/census/`.

Every page carries the same header: a small map of the city and the site's name, two rows of
links, and Home and About. Topics has the pages about one subject, which are Census, Schools,
Housing, Sale prices, Safety, Trees and Getting around. Tools has the pages that work across
subjects, which are the Data Explorer, the Neighbourhood Explorer and Experiments. A section with pages of its own shows
them in a third row. Census has the 2021 · 2016 map, the 2011 map and Census Insights. The
Neighbourhood Explorer has Compare and A–Z, which also covers the neighbourhood pages.
Experiments has About, Forecast method, School forecasts, Dwelling-value forecasts, Fourplex
zoning and Sixplex zoning. On phones the links fold behind a Menu button.

The header is defined once, in `scripts/site-nav.mjs`, which is also where a new page is added
to it; `vite.config.js` writes it into each page at build time, so a page holds only a `<!--
site-header -->` comment. `npm test` checks that every built page is in the header. The landing
page's cards are written from the same list, so a link added to a row needs a `blurb` there.
The header's map and the landing page's are drawn at build time from `insights.json` by
`scripts/city-map.mjs`. `site-nav.mjs` also writes, in `socialTags`, each page's canonical
address and the title, description and image that a shared link shows. The image is
`web/public/social-card.png`, which `scripts/make-icons.mjs` makes. For search engines, it
writes the build's `sitemap.xml`, which lists every page in the header, and a `robots.txt` that
points to it. It also gives each page schema.org JSON-LD from `structuredData`: the site on the
landing page, and a `Dataset` with its CSVs on the two census maps, from `DATASETS`. `npm test`
holds meta descriptions to 160 characters.

A second page, `/2011/`, shows 2011 on its own DA boundaries, 3,685 DAs in all, coloured on the
same classes as the main map and with the main map's measures. Dwelling types and ages come
from the 2011 Census and the rest from the 2011 National Household Survey, which was the
voluntary long form that year and whose income year was 2010. StatCan issued the survey's DA
table only to universities, as a Beyond 20/20 file, and `pipeline/README.md` gives the details.

Census Insights, `/insights/`, summarizes the City's 158 neighbourhoods across the 2006, 2011,
2016 and 2021 censuses. For 2006 it has the 19 measures that census's profile publishes on the
same terms, from `pipeline/census2006.py`. The page shows the city's figure for every measure
in each census, the ten highest and lowest neighbourhoods for a chosen measure and census, the
biggest rises and falls between any two censuses, with dollar changes adjusted for inflation by
Toronto's CPI, and a map of the neighbourhoods in any census or of the change from the census
before.

`pipeline/insights.py` computes the neighbourhood figures from the DAs by one method for all
three years. Shares come from summed counts; income medians are interpolated from pooled income
groups, except for 2011 household income, whose DA groups are incomplete. Other medians are the
median of the DA medians on the measure's own base. Against the City's official 2021
neighbourhood profile, shares and averages typically agree to within 0.3%, though the worst
cases differ by 4–6%. Household income medians differ by a typical 2.4%, with the same top-ten
neighbourhoods, and rent and dwelling value medians by a typical 2–3%.

School Insights, `/insights/schools/`, shows the Grade 3 and 6 EQAO results of the City's
English public and Catholic elementary schools and its neighbourhoods for the test years 2018,
2019 and 2022–2025, of which 2024 is preliminary. It has the City's figures by year and board,
a neighbourhood map, rankings, the spread of schools and neighbourhoods, how stable the results
are from year to year, the biggest changes, correlations with the schools' student shares and
with the 2021 Census, and a sortable table of every school. Its data is
`web/public/schools.json`, from `pipeline/school_insights.py`.

Housing Insights, `/insights/housing/`, covers new homes and the rental market. Its sources are
the City's building permits from 2000 on, development applications, rental demolitions,
registered apartment buildings and affordable rental pipeline; CMHC's starts, completions,
rents and vacancy; and StatCan's series for the City and CMA, namely population, prices, the
labour force, income and metro permits.

Its multiplex section follows the zoning by-laws that allowed fourplexes citywide (474-2023,
May 2023) and fiveplexes and sixplexes in Toronto and East York and Ward 23 (47-2025 and
654-2025, February and June 2025). It counts houseplexes of three or four and of five or six
units applied for on building permits, new or converted, from 2017 to the last whole month. It
shows them by quarter inside and outside the sixplex wards, either all of them or those with a
permit issued, and by ward in the quarters either side of 654-2025. The permit files have no
multiplex flag, so `pipeline/multiplex.py` reads a project's size from its proposed use or
description. The section says what that cannot show: homes built, projects still at the
Committee of Adjustment, three-unit houses that are a house with two secondary suites, and
projects filed without a size. Its tables are in `pipeline/multiplex/`.

By neighbourhood, the page maps and ranks permits, multiplexes, applications, demolitions, the
apartment stock, the affordable pipeline and household change, as counts or per 1,000
households. It also shows how concentrated new units are, correlates them with the 2021 Census,
compares net units on permits with census household change and tabulates CMHC's rents and
vacancy by zone. Its data is `web/public/housing.json`, from `pipeline/housing_insights.py`.

Sale Prices Insights, `/insights/prices/`, covers home sales from TRREB's quarterly community
reports, from Q4 2011 on. It shows the City's sales and average sale price by quarter, by
region, and the spread of the communities' medians. By neighbourhood, it maps and ranks the
median sale price, its standing against the City's, its change over one and five years, and
homes sold, as counts or per 1,000 households. It also correlates them with the 2021 Census and
compares the change in sale prices with the change in census dwelling values. Its data is
`web/public/prices.json`, from `pipeline/price_insights.py`.

Safety Insights, `/insights/safety/`, covers police-reported crime by year reported from 2014
on (assaults, break and enters, auto thefts, robberies and thefts over $5,000), shootings and
homicides from 2004 on, and people killed or seriously injured on the roads from 2006 on. It
shows the City's counts by year. By neighbourhood, it has a map that crosses the chosen
category with household income on a 3 × 3 bivariate key, or shows either alone. It also gives
each category's rate in fifths of the neighbourhoods by income, rankings, the change between
five-year periods and how the categories go together, along with correlations with the 2021
Census and with school results, sale prices, tree canopy, surface heat, turnout and short-term
rentals. Like the other Insights pages, it draws the neighbourhoods as SVG and loads no map
tiles. Rates are per 100,000 residents in the 2021 Census, which overstates the rate in places
that people visit more than they live in. Its data is `web/public/safety.json`, built by
`pipeline/safety_insights.py` from the output of `pipeline/crime.py`.

Trees and Heat, `/insights/trees/`, covers three subjects by neighbourhood: the 2018 tree
canopy from the City's Tree Canopy Study, the City's 688,000 street trees, and summer surface
temperature from 11 clear Landsat 8/9 passes in 2022-2025. For street trees, it gives trees per
hectare, large trees, trunk size and the commonest species. It sets the canopy against heat and
finds about 1.3°C cooler ground for every 10 more points of canopy, across neighbourhoods and
DAs alike. It also has a map that crosses the chosen measure with household income or shows
either alone, each measure in fifths of the neighbourhoods by income, rankings, and
correlations with the 2021 Census, crime, school results, sale prices, turnout and short-term
rentals.

Inside the neighbourhood draws a chosen neighbourhood's DAs on the city-wide DA classes, with
its hottest and coolest DA and the heat gap between its 10th and 90th percentile DAs, and lists
the widest gaps. The DA outlines are `trees_da.json` (0.6 MB, 0.23 MB compressed), fetched only
when the section nears the screen. Hot and vulnerable scores each neighbourhood's vulnerability
as its mean percentile rank on the census measures the reader ticks. These are 65 and over, low
income and 5+ storey apartments by default, with renters, crowding and children also offered.
The section maps the score against heat and lists the neighbourhoods in the top third on both.
What's planted lists the commonest street trees city-wide and in a picked neighbourhood against
the 10-20-30 rule, that is, no species over 10%, no genus over 20% and no family over 30%.
Species diversity, Norway maple's share and the commonest genus's share can be mapped, from the
species tables that `pipeline/trees.py --species` writes.

Toward 40% canopy sets the City's target of 40% canopy cover city-wide by 2050, which Council
reaffirmed in 2021, against the 26.2% canopy measured here. The City's own 2018 estimate is
28.4-31%. The section lists the neighbourhoods furthest from 40% of their area, in hectares or
points, and points to the City's Tree Equity Score Analyzer for planting priorities. How tall,
and whose uses a second City map, which gives a point and a height for each of 1.25 million
trees that its software finds in aerial laser scans, on public and private land. It is read by
`pipeline/tree_points.py` and kept in `pipeline/treepoints/`. The trees' median height is
12.8 m, and 37% are 15 m or taller. Of the trees, 41% stand on land with a public owner
listed, of which road allowances account for 22%, parks 9% and conservation lands 7%. Tall trees, median height and the
share on public land can be mapped, ranked and set against income. It is a map of the larger
trees, not a count; downtown, it finds fewer than the street-tree inventory lists. It follows
the 2018 canopy closely, with a rank correlation of 0.95, and every point is dated 2021. It
therefore adds height and ownership but says nothing about canopy since 2018.

Canopy change, 2008 to 2018, sets the City's 2008 tree cover by neighbourhood against its 2018
land cover. The city-wide change depends on whether 2018's shrubs count: it goes from 27.9% to
25.9% as trees only, or to 30.6% with shrubs, while the City's sampled headline is 26.6% to
28.4%. The map therefore shows each neighbourhood's change against the city's, on either
reading, from `pipeline/trees.py --canopy-change`. Day by day maps each of the 11 Landsat days
on one colour scale and lists the neighbourhoods in the hottest sixth on nearly every day, from
the `lst_by_pass_nbhd.csv` that `pipeline/trees.py` writes. The page loads no map tiles. Its
data is `web/public/trees.json`, built by `pipeline/trees_insights.py` from the output of
`pipeline/trees.py`.

Getting Around, `/insights/transport/`, is the one topic shown by month, because its sources
are that fine. They are every Bike Share Toronto trip from January 2017 on, 44 million of them;
the City's daily summary of ride-hail trips from 2018 on; the TTC's schedule and its log of
subway delays from 2014 on; and the City's permanent bicycle counters. For the city, the page
has each source's latest month against a year before and the series month by month. Bike Share
is also stacked January to December by year, and Bike Share and ride-hail are shown as the year
to each month against 2019. Bike Share's trips are also shown by the hour of the day.

Bike Share's trips are by station, so they can be mapped by neighbourhood for any year or month
from 2019. The map shows trips started or ended, as counts or per 1,000 residents, the change
from a year before, trips ended per 100 started, and today's stations and docks, with the
stations as dots. The section also has rankings, a picked neighbourhood's trips month by month
and its busiest stations, and correlations with the 2021 Census. Of the 158 neighbourhoods, 140
have a station. The trip files do not say where a station is. Current stations are placed from
Bike Share's live list and removed ones by the intersection they were named for; 98% to 100% of
a month's trips start at a station with a place. The files' member and casual labels cannot be
used from October 2021 to December 2023, so the page shows those months' trips whole.

The TTC publishes no ridership by route, station or month, so transit appears through its
schedule and its delays. By neighbourhood, the page shows the departures on a weekday by mode,
Sunday service against a weekday's, and the share of residents within 400 m of a stop served
every 10 minutes all day, which is 74% city-wide, or within 800 m of a subway or LRT station,
which is 32%. For the subway, it shows the minutes trains were held by year and cause group,
and the stations where the most delay began over the last twelve months. The City keeps no past
schedules, so only the current one is available, and the service figures gain a period each
time the TTC publishes a new schedule, about every six weeks. Its data is
`web/public/transport.json`, which `pipeline/transport_insights.py` builds from the counts that
`pipeline/bikeshare.py`, `pipeline/transport.py` and `pipeline/ttc.py` keep in
`pipeline/bikeshare/`, `pipeline/transport/` and `pipeline/ttc/`. Five of its neighbourhood
measures are in the Data Explorer: Bike Share trips and docks per 1,000 residents, weekday TTC
departures per 1,000 residents, and the two shares of residents near transit. Four of them make
up the Neighbourhood Explorer's Getting around theme.

On the Safety, Trees, Getting Around and Explorer pages, a neighbourhood can be picked on any
map, chart or list, or found by name in a menu, and is then marked everywhere on the page.
Every Insights, Explorer and Forecasts page opens with a contents list. Once the list has
scrolled away, a "↑ Contents" button at the corner of the screen comes back to it. The Trees
measure menu stays pinned only over the sections it drives. Tooltips work by touch on every
Insights page: a tap shows the figures and the
next tap elsewhere hides them. Under each line and bar chart, "Figures as a table" opens the
chart's numbers as a table, for screen readers and for copying. A page whose data fails to load
says so and offers to try again.

The Data Explorer, `/insights/explorer/`, offers every neighbourhood measure on the site in one
menu, 74 measures from the census, safety, schools, sale prices, housing, trees and heat,
getting around, elections and short-term rentals. Up to three can be chosen, each with its own
period. The page shows the view that suits the number:
- **One:** the map with a period slider on one colour scale for all periods, the spread, the
  highest and lowest neighbourhoods, the median neighbourhood over time with the middle half and
  middle 80% and a picked neighbourhood's line, the biggest rises and falls between two periods,
  how stable the ranking is, and the other measures it goes with, from other sources and its own.
  Picking one adds it as the second measure.
- **Two:** the scatter with its rank correlation, both on one two-colour map, the second across
  fifths of the first, the neighbourhoods furthest from the pattern in ranks, the correlation
  at each time both have a figure on a fixed -1 to 1 scale, change against change, leads and
  lags between two yearly measures, and the two spreads. Sections that need a history say why
  when a measure is a single figure or the two do not overlap.
- **Three:** the three pairs in ranks, the first two coloured by thirds of the third with the
  correlation within each third and the partial rank correlation, three small maps, a picked
  neighbourhood's percentile on each, and the eight high/low combinations on a map.
The picked neighbourhood is marked in every chart, the link holds every choice, and Download CSV
gives the chosen measures at their chosen periods. Its data is in `web/public/explorer/`, from
`pipeline/explorer_data.py`: a catalogue and one file per source, each fetched when a measure
from it is first used. The code is `web/src/explorer.js`, which handles the pickers, the link,
picks and the CSV, with `explorer-core.js` and one module per view.

The Neighbourhood Explorer, `/insights/neighbourhoods/`, starts from a neighbourhood instead of
a measure: pick one and it shows which of the other 157 are most and least like it. Likeness is
an affinity out of 100, from 64 of the Explorer's measures at their latest period, grouped into
ten named themes: Income, Housing costs, Homes, People, New building, Safety, Schools, Trees
and heat, Getting around and Voting. It is computed in three steps:
- every measure becomes a percentile rank among the 158 neighbourhoods;
- two neighbourhoods' gap on a theme is the mean difference in their ranks on its measures, and
  their overall gap the mean of the theme gaps, so a theme with ten measures counts no more
  than one with four;
- affinity is 100 less the gap. Two neighbourhoods taken at random average about 67.

The arithmetic is `web/src/affinity.js`, shared with the build's neighbourhood pages.

The neighbourhood pages, `/n/<slug>/`, and their index, `/n/`, are plain HTML that
`scripts/nbhd-pages.mjs` writes into `web/n/` on every build; git ignores the folder. A slug is
the City's name in plain lower-case words, such as `/n/south-riverdale/` or
`/n/oconnor-parkview/`. The pages are built from the files the Explorers read:
`neighbourhoods.json` for each measure's latest figure, the themes and kinds;
`explorer/catalogue.json` for definitions; `explorer/census.json` for the census measures since
2006; and `insights.json` for the point the census-map link opens on. Each page has a locator
map, six figures at a glance, and every measure of the ten themes with its period and its rank
among the neighbourhoods that have a figure. Ranks run from the highest, and a neighbourhood
with no figure has no rank. The page also has the census measures at each census since 2006,
its five closest matches and three least alike on all ten themes, which are the same as the
Explorer's, its kind, and links into the census map and both Explorers, which open on it. The
pages exist so that a search for a neighbourhood finds its figures without running a script.
The sitemap lists them, the header's A–Z links to the index, and the landing page's map and
menu open them. The pages add about 11 MB to the deploy, that is, 158 pages of about 70 kB
each, or about 18 kB each compressed.

On the Neighbourhood Explorer, Safety, Trees and the Data Explorer, a small box finds the
neighbourhood an address or intersection is in (`web/src/addressfinder.js`), for readers who do
not know the City's names. It reuses the census map's address lookup and the 2021 figures
file's DA neighbourhoods, both loaded only when the box is first used. A DA that straddles a
boundary, of which there are 13, is reported as mostly in one and partly in the other, and
picking a name in the answer picks that neighbourhood on the page.

Any theme can be unticked, Voting being the obvious one, and likeness can be measured on one
theme or one measure alone. The theme checkboxes sit just above the map of affinity, or above
Typical and distinctive until a neighbourhood is picked, with a note that they change the
affinity scores but not the kinds or the map of likeness, which are fixed. The page has the map
shaded by affinity with the ten most and least alike, and every neighbourhood in a sortable
table, theme by theme. It has the closest and furthest matches on each theme, a side-by-side of
the picked neighbourhood and any other on every measure, the nine kinds of neighbourhood on a
map, and the most typical and most distinctive neighbourhoods and closest pairs. It also shows:
- **Twins across town:** the closest matches at least 10 km away, and the closest pairs that
  far apart. Likeness is partly local: a neighbourhood's ten closest matches are typically
  about 5 km off, against 12 km for any two.
- **Since 2006:** the same affinity on the 18 census measures that go back to 2006, in the
  Income, Housing costs, Homes and People themes, at each census. It is shown for the picked
  pair and for the picked neighbourhood against all the others, with the neighbourhoods it has
  grown most like and furthest from.
- **A map of likeness:** every neighbourhood placed on the two axes that separate them most –
  the first two principal components of the percentiles, which hold about 46% of the variance –
  coloured by kind, by how firmly each belongs to its kind, or by affinity with the picked
  neighbourhood. It is a picture, not the measure: the lists come from the gaps.

The kinds cut a continuum, with a silhouette of about 0.1, so each neighbourhood also carries
its next nearest kind. A single clustering also changes with the figures it is given: a new
quarter of sale prices used to redraw two of the kinds and leave them without names. The kinds
are therefore cut once and locked (`pipeline/kinds.py`, `pipeline/kinds/`). The clustering is
Ward's method on the percentiles, in eight groups, with a missing figure set at the median and
every theme but Voting and Getting around weighted equally. Getting around is left out because
the kinds were locked before it was added; it will count when they are cut again. The same
clustering is rerun 72 times, each with something left out: one measure in turn (56 runs), one
theme in turn (8), or the latest period of one source or of all, with the census at 2016 for
2021 (8). Two neighbourhoods' agreement is the share of reruns that put them in the same group.
The kinds are average-linkage clusters of that agreement, cut at nine, which is the most that
leaves no kind with fewer than four neighbourhoods. The page says this in plain words near its
top and in full at its foot.

Seven of the nine kinds hold together in about 80% of reruns or more. The other two, the
fast-building apartment areas and the modest house suburbs, hold in 66% and 73%, and the page
says they are looser. The same can be measured one neighbourhood at a time.
`pipeline/kinds/grouped.csv`, which is part of the lock, has for each neighbourhood the share
of reruns in which it was grouped with the members of every kind. With its own kind, that share
is 90% or more for 38 neighbourhoods and under 60% for 10. Cabbagetown-South St. James Town,
New Toronto and Mimico-Queensway are lowest, at 42%. The map of kinds and the map of likeness
can be switched to "How firmly", which fades each neighbourhood's colour by that share. A
picked neighbourhood gets a bar for each kind it was grouped with. The bars need not add to
100%, because a run makes eight groups and some kinds therefore always share one.

The kinds' names are written by hand in `pipeline/kinds/names.json`. A data refresh changes
what a kind is like – its highest and lowest measures, its centre – but never its members or
name. The kinds are to be cut again with `make kinds-recut` once the 2026 Census is fully
released, and `make kinds` reports how the locked kinds hold on current figures. The link holds
every choice. The page's data is `web/public/neighbourhoods.json`, from `pipeline/affinity.py`
(`make neighbourhoods`, run after `make explorer`), where the choice of method is recorded. The
code is `web/src/neighbourhoods.js`, which works out the affinity in the browser.

Experiments, `/experiments/`, introduces the pages that ask more of the data than the rest of
the site does. It says what they are, how they are run and how to read them: the method is
written down first, every number comes with a range, and failures are published. They are the
forecasts and the fourplex and sixplex studies below. The forecasts keep their `/forecasts/`
addresses.

Fourplex zoning, `/experiments/fourplex/`, tests the May 2023 citywide by-law (By-law 474-2023)
that allowed up to four homes on low-rise residential lots across Chapter 10 of Zoning By-law
569-2013 (`toronto_zoning_4326.gpkg`). Before May 2023, 273,920 parcel addresses zoned `RD`
detached, `RS` semi-detached and `RT` townhouse prohibited duplexes, triplexes and fourplexes,
while 155,115 zoned `R` and `RM` already listed them. The first group is 64% of Chapter 10,
held fixed as of the design date. On those newly unlocked lots, multiplex homes proposed jumped
from 28 in the two years before (2021 Q2 to 2023 Q1) to 797 in the first two years after (2023
Q3 to 2025 Q2) and 1,890 through 2026 Q3. Per parcel, they passed old-city `R` lots after
mid-2025, while `RM` stayed ahead of both.

The lot-weighted comparison across the 154 residential neighbourhoods returned −499 homes, with
a 90% permutation range of −831 to −170. It failed all three placebo tests and is left up as
written. There are two problems with it. First, `R` and `RM` were already rising faster before
2023; the early placebo gives about three-fifths of the headline slope. Second, By-law 474-2023
also lifted unit and floor-space limits inside `R` and `RM` right after provincial Bill 23
waived development charges.

For the Sixplex page, inside the sixteen wards left at four units, 76% of post-2023 Chapter 10
multiplex homes sit on newly unlocked `RD`/`RS`/`RT` lots. In levels, proposals on those lots
show no levelling off yet: a four-quarter half-life from May 2023 fits worse on levels. On
neighbourhood slopes against `R` and `RM`, however, a half-life is not pinned down, which
leaves Sixplex's fade an assumption. Its data is `web/public/fourplex.json`, from
`pipeline/fourplex_insights.py` (`make fourplex`), which reads `pipeline/fourplex/` from
`pipeline/fourplex.py` (`make fourplex-data`). `make refresh-multiplex` recounts permits with
`--refresh`, so that the baseline lots stay fixed. The code is `web/src/fourplex.js`.

Sixplex zoning, `/experiments/sixplex/`, asks whether the June 2025 by-law that allowed six
homes on a lot in the eight wards of the Toronto and East York district, leaving sixteen at
four, has added homes. Its projects are the Housing page's list of houseplexes
(`pipeline/multiplex/projects.csv`), so the two pages count the same ones. Its homes are the
dwelling units each project's permit creates, by ward and quarter, each dated by the
application or revision that proposed it. It compares the eight wards with the sixteen before
(2023 Q3 to 2025 Q2) and after. The other wards were gaining on the eight before the by-law, so
the estimate carries that trend on, fading, and counts the homes beyond where the eight were
heading. The fade, in which the trend's pace halves every year, is an assumption, and the page
states it as one. Its range comes from a permutation test over every choice of 8 wards of 24,
with the trend refitted in each.

The page opens with the answer in plain words and one chart, then the buildings of five or six
homes that followed the by-law, why the rest of the city is not a like-for-like comparison, and
how sure the answer is under five assumptions about the catch-up. A technical appendix, closed
until opened, holds how the estimate is made, the comparison fixed in advance, which is a
difference in differences of ratios with no trend, and its range, the placebos for both, each
check, every ward, and the definitions.

As of 2026 Q3 the estimate is about 250 more homes, with a range from about 140 fewer to about
490 more: a gain on the best estimate, and not distinguishable from none. It runs from about
100 more if the catch-up stopped at the by-law to about 310 if it never slowed. The comparison
fixed in advance gives about 130 fewer, with a range of 540 fewer to 170 more, and fails or is
doubtful on two of three placebos. The trend's placebo estimates, by contrast, sit near no
effect, although its test is the blunter of the two. The headline was changed from that
comparison to the trend after the results were seen, and the page says so.

There are four things the page cannot show. The first is whether the homes get built, since
these are applications. The second is the long run, since the data cover five quarters. The
third is the effect of the zoning (By-law 654-2025) apart from the development charges dropped
on the fifth and sixth homes a month later (By-law 845-2025). The fourth is what the eight
wards, which were not chosen at random, would have done otherwise. Ward 23, which got six homes
earlier under its own by-law, is in neither group. The Housing page, which describes where six
are allowed, counts it with the eight. The design is in `pipeline/sixplex_insights.py`'s
docstring, with the date it was fixed and how it was rebuilt on the Housing page's list. Its
data is `web/public/sixplex.json`, from `pipeline/sixplex_insights.py` (`make sixplex`), which
reads `pipeline/sixplex/` from `pipeline/sixplex.py` (`make sixplex-data`). The code is
`web/src/sixplex.js`. The page is by ward, so it adds nothing to the two Explorers.

Forecasts are an exercise in how far public data can be pushed, not advice, and each forecast
page opens by saying so. Forecasts, `/forecasts/`, sets out how the forecasts are made and
tested – the method, the rungs, the backtests, the decision rule and the ranges – with a page
for each target. School Forecasts, `/forecasts/schools/`, maps and lists each neighbourhood's
forecast Grade 3 and Grade 6 score for 2026-27 with its 80% range. It tabulates every rung's
errors in the backtests, the holdout and the frozen 2025-26 forecast, which is scored on EQAO's
results by `make eqao`, along with the ranges' coverage and the 2019 to 2022 results by school
low-income share. Dwelling Value Forecasts, `/forecasts/value/`, maps and lists each
neighbourhood's forecast median value of owned dwellings in the 2026 Census with its range. It
tabulates every rung's errors, the range's coverage on 2016 to 2021, and the TRREB figures
behind the City's nowcast.

Their data is `web/public/forecasts.json`, from `pipeline/forecast_pages.py` after `make
forecast`. The method and every run's results are in `docs/forecast-spec.md`. A published
forecast is frozen in `pipeline/model/`, and `make forecast` reproduces it, warns if it cannot
and never replaces it. The two school forecasts published so far imply a small rise in the City's
level that the model does not forecast, and the page says so. School forecasts from the 2027 to
2028 one on are centred, so that together they imply no change.

### Measures

The measure menu has six sections:

| Section | Measures | Unit |
|---|---|---|
| Income | Median household income, total and after tax; median income of people aged 15+ with income ("recipients"), total and after tax; average household income | dollars, income years 2015 and 2020 |
| Low income and transfers | People in low income (LIM-AT prevalence); share of total income from government transfers | percent, income years 2015 and 2020 |
| Housing | Renter households (share of private households); households spending 30% or more of income on shelter costs (owners and tenants with income); owner households and tenant households spending 30% or more; tenant households in subsidized housing | percent, 2016 and 2021 Census |
| Housing costs and values | Median value of owned dwellings; median monthly shelter costs of owners; of renters | dollars, 2016 and 2021 Census |
| Dwellings | Single-detached houses; apartments in buildings of 5+ storeys; condominiums (each a share of occupied private dwellings); dwellings built in the five years before the census (2011–2016, 2016–2021); built in 1960 or before; households in housing not suitable for their size | percent, 2016 and 2021 Census |
| People | Bachelor's degree or higher (aged 25–64); moved in the past year; in the past five years; immigrated in the five years before the census; aged 0–14; aged 65 and over | percent, 2016 and 2021 Census |

The popup and the pinned comparison list the measures in the current section. Rates are
published with one decimal, while shares such as renters, condominiums or movers are computed
from StatCan's counts in `pipeline/measures.py`, which lists every characteristic by ID and
name. A rate's change is in percentage points (pp), not restated for inflation.

### Census years and change

- **2016 / 2021** show each census on its own DA boundaries, of 3,702 and 3,743 DAs. Both
  use one colour scale, 6 quantile classes over the 2016 and 2021 DAs pooled, so that a
  colour means the same value in either year. Where a sixth or more of DAs are at exactly
  0%, as for condominiums, subsidized housing, new dwellings and others, 0% is the first
  class and the other five split the rest. The 2016 tiles load on first use.
- **Change** (2021 boundaries) shows the change for each DA on a red-grey-blue scale
  centred on zero. A dollar measure's change is after inflation by default, or in nominal
  dollars. A rate's change is in percentage points, and either can instead be shown as the
  change in percentile rank, in points. For inflation, 2015 incomes are multiplied by
  1.0935 to give 2020 dollars, from Toronto's all-items CPI of 128.3 and 140.3, and 2016
  dwelling values and shelter costs by 1.1015 to give 2021 dollars, from a CPI of 131.0 and
  144.3. The CPI is table 18-10-0005-01, kept in `pipeline/cpi.json`. Red always means the
  value fell, which for low income or shelter costs means fewer people affected.
  Only DAs whose boundary is identical in both censuses are compared, according to
  StatCan's DA correspondence file: 3,606 of 3,743, or 96%. The other 137 were split or
  redrawn. A median cannot be split or combined across new boundaries, so they are shown
  dotted, not estimated. DAs whose measure was not published in either year are hatched.
- The popup lists both years, the change and the percentile change for the measures in
  the current section. It also has a histogram of all Toronto DAs with this DA's bar in
  orange and a line at the city-wide figure, or at zero for change. The histograms are in
  `breaks.json`, built by `pipeline/distributions.py`.
- **Links.** The URL hash holds the measure, view, change basis, the open DA (`da`), the
  pinned DA (`vs`), the boundary overlay (`o`) and, once the map has moved, the map
  position, for example `#m=med_hh_tot&y=change&c=real&da=35204265&vs=35202681&o=ward&at=13.5/43.73/-79.38`.
  Opening such a link selects that DA. If the DA is not in the loaded tiles, it is looked
  up like a DA-number search. "Copy link to this DA" in the popup copies the link. Search
  works in every view. In 2016, a split DA opens its 2016 parent, and a redrawn one
  outlines every 2016 DA it overlaps.
- **Legend as a filter.** Hovering over a colour class in the legend, or tabbing to it,
  fades every other class. Clicking keeps that class until "Show all" or a second click.
  A kept class survives a change of measure, a switch between 2016 and 2021 and between
  real and nominal dollars. It is cleared on a switch between the census and change views
  or to or from percentile points, where the classes differ.
- **Wheel zoom** is linear and bounded (`web/src/wheel.js`): a mouse notch zooms the same
  whether the driver sends it as one event or a smooth-scroll stream of thirty, a frame
  applies at most a quarter of a level, and input that piles up while tiles load is
  dropped rather than applied late, so the zoom stops when the wheel does.
- **Map detail** is for machines that draw the map in software, such as a browser with
  graphics acceleration switched off by policy or an old integrated chip. Medium and low
  draw on a canvas at 0.8 or 0.67 pixels per CSS pixel. They use a basemap without the
  fills and minor roads that show least under the DA colours, DA outlines from z12 only
  (z13 at low), the hovered DA paled rather than outlined, and a filtered copy of the
  tiles that outlines only the open, found and pinned DAs. Low also leaves the major roads
  to z12 and over, while keeping the highways. Under SwiftShader on four cores, a frame
  went from 91 ms at full to about 32 at medium. On two cores, low's later roads and
  outlines took low's frame at z12 from about 87 ms to 57, and at the opening view from 62
  to 45. A map opens with its level's layers already thinned. The level is chosen by
  `q=auto|full|medium|low` in the hash or by the footer's "Map detail" buttons. A first
  visit opens at medium, or at low where the browser reports a software graphics driver –
  SwiftShader, Microsoft's Basic Render Driver or llvmpipe – so that a slow machine never
  loads full detail first. Auto then measures the first frames after load, at rest and
  then repainting, at the level on show. It scales the difference to full detail's cost,
  since a medium frame costs about 0.35 of a full one and a low one 0.2, and takes medium
  when that runs over 30 ms past the display's interval and low when it runs over 90 ms.
  A verdict of full from a cheaper level is then checked at full itself, since full
  follows the screen's pixel ratio and the others do not. A chosen level is kept; a
  measured one is kept for a week. The line beside the buttons says which is on and why.
- **Diagnostics.** Adding `diag` to the hash (`/census/#diag`) overlays the graphics driver, load
  timings, frame and input times, long tasks and the raw mouse-wheel events, for reporting
  problems from a machine without developer tools. Pressing `p` samples the main thread
  for 20 s and lists where the time went, with what happened meanwhile: frames shown, long
  tasks, slow input and the graphics card's time per frame, from a GPU timer query where
  the driver has one. The `Document-Policy: js-profiling` header in `web/public/_headers`
  allows the sampling. `b` and `d` hide the basemap or the DA layers, to feel which side a
  slow drag comes from.
- **Old links** keep working: `c=real` or `c=dollars` on a rate measure opens its
  percentage-point change (`c=pp`).
- **Pin to compare.** "Pin to compare" in the popup outlines that DA in purple; clicking
  another DA then adds a table of the pinned DA, this DA and the difference for the
  measures in the current section, in the current view's terms. The chip at the top of
  the map, or at the bottom on phones, unpins it. On phones, pinning closes the details
  sheet so that the map is clear for the second tap. The pin follows a switch to the other
  census only if the DA's boundary is the same in both.
- **Boundaries.** The legend's Boundaries control draws City neighbourhood or ward
  outlines, with labels, over the DAs, and FSAs – the first three characters of a postal
  code – when the pipeline had StatCan's FSA file. It lists only the layers in
  `overlays.pmtiles` and is hidden if that file was not built.
- **Keyboard and screen readers.** Tab to the map: a crosshair marks the centre, arrow
  keys pan and + / − zoom, and the DA under the crosshair is announced after each move.
  Enter or Space opens it; Escape closes it.

### Search and place names

- **Search** accepts a street address (`100 Queen St W`, `1203-100 Queen St W`,
  `978 1/2 Kingston Rd`), an intersection (`Yonge & Bloor`, `King St W and Spadina Ave`),
  a City neighbourhood's name or a DA number. It works offline against the City of Toronto's
  official address points
  and intersection file, pre-assigned to DAs in the pipeline. No geocoding service is
  called. Only exact official addresses resolve:
  - an address in more than one former municipality, for example `1 Byng Ave`, asks which one;
  - a number that is not on the street suggests the nearest listed numbers;
  - an address naming another municipality (`…, Mississauga`) is refused;
  - most intersections lie on DA boundaries, because DAs are bounded by streets, so all DAs
    meeting there are outlined and you pick one;
  - a neighbourhood's full name (`Rustic`) zooms to it and outlines it; part of a name
    lists the neighbourhoods it could be, and a word that is also a street (`Yonge`)
    lists them under the hint to add a number or a cross street;
  - a postal code is refused with a line on what to type instead: the City's address
    list has none.
  The index, `search.json`, is about 4.7 MB, or 1.1 MB compressed, and loads the first
  time the search box is used.
- **Snapshot.** The camera button, under the zoom buttons, works like a snipping tool:
  drag a rectangle over the map, or take the whole view, then preview, copy to the
  clipboard or download a PNG. The options are a title, a legend strip that fits any
  width, the selected DA's figures beside the map or below it for narrow snips, a callout
  labelling the selected DA, and screen or 2× resolution. The clicked or searched DA
  keeps an orange outline so its borders show in the image. Everything is drawn in
  exact sRGB with dark text, which avoids over-saturated system screenshots on HDR or
  wide-gamut displays. Credits are always included.
- **Place names.** DAs have no names; StatCan identifies them only by number. The popup
  shows the City of Toronto neighbourhood (one of 158) that covers most of the DA, or
  "mostly X, partly Y" for the 13 DAs split between two.

The site is fully static. A Python pipeline turns Statistics Canada bulk downloads into one
PMTiles file of DA outlines per census, about 1.2 MB for 2021 and 0.9 MB for 2016, the figures
as one small JSON file per measure and census in `data/figures/`, and `breaks.json`. It is
hosted as a Cloudflare Worker with static assets only, with no Worker script and no API keys.
The basemap is Protomaps' map of OpenStreetMap, kept on the site as described below.

The street map under the census maps is the site's own too. `pipeline/basemap.py` (`make
basemap`) reads the tiles that cover Toronto and a margin, from zoom 0 to 14, out of Protomaps'
daily OpenStreetMap build by HTTP range requests. These come to about 23 MB in 937 tiles, and
the script writes them to `web/public/basemap.pmtiles`. The file is unpacked into static tiles
like the others. Its layers, in `scripts/basemap-style.mjs` from `@protomaps/basemaps`, and its
Noto Sans label fonts, in `web/public/fonts`, are the site's own, so opening a map asks no
third party for anything. The streets change slowly under a census map, so the file is
committed and redone rarely. For a newer build, delete it and run `make basemap`; Protomaps
keeps a week of builds.

Cloudflare's cache answers HTTP Range requests with the whole file, so serving the .pmtiles
directly would make every visitor download all of them. Instead, `scripts/extract-tiles.mjs`,
which `vite.config.js` runs on every dev start and build, unpacks each archive into gzipped
z/x/y files under `web/public/tiles/<name>-<hash>/`. There are about 1,900 files, 937 of them
the street map, plus empty ones for squares with no data inside the bounds, which would
otherwise 404. None of them is committed. MapLibre fetches only the tiles in view, which is
about 130 KB, or two z10 tiles, for the opening whole-city view on a desktop. The tiles carry
only each DA's number. `web/src/figures.js` fetches the figures of the measure on show, about
55 KB with the place names and population, and attaches each DA's colour class to its tile
feature through feature state, so that a change of measure never refetches tiles.
`census/index.html`, like `2011/index.html`, starts the opening view's tile and figure
downloads before the app script arrives, and the DA layers go in at `style.load`, so that they
load alongside the basemap rather than after it.

On the map pages, the site header, the controls and the map fill the screen between them, and
the footer sits below, a scroll away. The opening view, `openingCamera` in `web/src/common.js`,
which the preloaders mirror, fits the whole city on a wide screen. On a narrow one, where
fitting Toronto's width would leave empty bands above and below, it fills the map's height
instead, up to one zoom level closer, and the east and west ends are a pan away. A link with a
view (`#at=`) opens on that view. `web/src/main.js` inflates the tiles itself, so it works
whether or not a server marks them `Content-Encoding: gzip`. `web/public/.assetsignore` leaves
the archives out of the deploy.

```
pipeline/            Python + Makefile: raw downloads -> GeoJSON -> PMTiles, search index
web/                 Vite app (index.html, src/, public/ with tiles, breaks, search, _headers)
scripts/             the header and share tags, tile extraction, the size check, the site's tests
docs/                data catalogue and update schedule; the forecasts' specification
.github/workflows/   tests on every pull request (ci.yml); the scheduled data refresh
wrangler.jsonc       Worker config: serves ./web/dist as static assets
```

### Run locally

The site requires Node 22.12+.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # -> web/dist (about 54 MB in ~2,240 files; the census map's first load about 2.25 MB before the street map)
npm test           # search, wheel zoom, figures loader, header and share tags, basemap style, the committed figures
```

The build stops if the census map's first load passes 2.75 MB or the deploy passes
Cloudflare's limits (`scripts/check-size.mjs`). `npm test` includes checks on the committed
data itself (`scripts/data-invariants.test.mjs`). `make test` runs these and the pipeline's
own tests (`pipeline/tests/`), and both run on every pull request
(`.github/workflows/ci.yml`).

### Rebuild the data

Every dataset, its publisher's update cadence, what the site holds now and how to refresh it
are in [docs/data-catalogue.md](docs/data-catalogue.md), along with the update schedule. The
schedule has a monthly run for Getting around and multiplexes, with the Fourplex and Sixplex
zoning experiments; a quarterly run for TRREB, Inside Airbnb and the City's street trees and
tree points; two annual runs; and the 2026 Census releases. The monthly and quarterly runs and
the yearly police and housing refreshes are automated. The Data refresh workflow
(`.github/workflows/data-refresh.yml`, `pipeline/data_refresh.py`) runs on that schedule and
opens a pull request with what changed, for review before merging. It runs as two jobs: one
that downloads and rebuilds with read-only access to the repository, and a second that only
applies the first's patch and opens the pull request. A source that cannot be read in full,
such as a TRREB report with a row that does not parse or a download cut short, fails the run
instead of publishing part of it.

The derived `web/public/*.pmtiles` (including `overlays.pmtiles` and `basemap.pmtiles`),
`breaks.json`, `search.json`, `data/figures/` and `data/*.csv` are committed, so a rebuild is
only needed to change the pipeline. `make deps` installs the exact versions that built the
committed data from `pipeline/requirements.lock`, a freeze under Python 3.14, while
`pipeline/requirements.txt` has the direct dependencies and their lower bounds. The commands
run from WSL, Linux or macOS, with Python 3.14 and tippecanoe installed:

```sh
python3 -m venv ~/.venvs/toronto-dash && . ~/.venvs/toronto-dash/bin/activate
make deps
make data          # download -> build.py -> tippecanoe -> search_index.py, overlays, insights, both Explorers
make test          # the pipeline's tests, then npm test
make cpi           # refetch the CPI from StatCan's Web Data Service, then make breaks
make breaks        # redo breaks.json histograms/CPI and the CSVs from pipeline/out
make overlays      # boundary overlays -> web/public/overlays.pmtiles
```

Without the raw files, `make from-extracts` rebuilds the neighbourhood figures and the two
Explorers' data from Toronto's rows of the census profiles, which are kept in
`pipeline/extracts/`. It runs on any checkout, with Python alone. Some of those extracts,
from the 2011 National Household Survey and the 2006 profile, come out of Beyond 20/20
tables that need pyivt to read; `make pyivt` installs the pinned version.

StatCan's site blocks scripted downloads with a bot challenge. If `make download`
reports that, fetch the files it prints in a browser into `pipeline/raw/`. The City of
Toronto portal sometimes times out; rerun `make download` later.
Source URLs, row counts and processing details are in
[pipeline/README.md](pipeline/README.md).

### Deploy

The GitHub repo is connected to the Cloudflare Worker `sixfigures` (Workers Builds),
so every push to `main` deploys. The dashboard deploy command is `npx wrangler deploy`.
No dashboard build command is needed, because `wrangler.jsonc` sets
`build.command: "npm run build"`, which wrangler runs before each deploy.

Manual deploy from a machine logged in with `npx wrangler login`:

```sh
npm run deploy     # vite build && wrangler deploy
```

`web/public/_headers` sends every response a Content-Security-Policy that allows the
site's own files and nothing else – no third-party script, style, font or request – along
with `nosniff`, a referrer policy and no framing. `vite preview` sends the same policy. It gives
`tiles/*`, `search.json` and hashed assets a one-year immutable cache and `index.html`
no-cache. The tile directories are named after the
archive's content hash and the page requests `search.json` with `?v=<content hash>`,
so a data rebuild still reaches visitors.

### Data downloads

The census map's footer links to two CSVs with one row per DA, built by `pipeline/exports.py`.
Their values match the popups, with dollars rounded to whole dollars and rates to one decimal.

- `/data/toronto_da_income_2021.csv`: 3,743 DAs on 2021 boundaries.
  - `dauid`; `nbhd_id`, `nbhd`: the City neighbourhood covering most of the DA; `nbhd2`:
    a second neighbourhood when the DA is split between two (otherwise empty).
  - `pop21`: 2021 population; `hh`: private households.
  - `same_boundary_2016`: 1 if the DA's boundary is identical in 2016 (change is
    only reported for these), else 0.
  - For each income measure `med_hh_tot`, `med_hh_at`, `med_ind_tot`, `med_ind_at`
    (median household total / after-tax, individual total / after-tax) and
    `avg_hh_tot` (average household total):
    `<m>_2020` and `<m>_2020_pctl` (value and percentile rank among Toronto DAs, 2021
    Census); `<m>_2015` and `<m>_2015_pctl` (the same DA in the 2016 Census, boundary-
    identical DAs only); `<m>_change` (nominal dollars), `<m>_change_real` (2020
    dollars, 2015 value × the CPI factor in `breaks.json`) and `<m>_change_pctl`
    (percentile points).
  - For `lim_at` (% of people in low income, LIM-AT) and `transfers` (% of total
    income from government transfers): `<m>_2020`, `<m>_2020_pctl`, `<m>_2015`,
    `<m>_2015_pctl`, `<m>_change` (percentage points) and `<m>_change_pctl`.
  - For the census-dated rates `renter` (% of private households renting), `shelter30`
    (% of owner and tenant households with income spending 30%+ of it on shelter),
    `owner30`, `tenant30` (the same among owners, tenants), `subsidized` (% of tenant
    households in subsidized housing), `detached`, `apt5`, `condo` (% of occupied private
    dwellings that are single-detached, apartments in 5+ storey buildings,
    condominiums), `built_new`, `built_old` (% built in the five years before the
    census, in 1960 or before), `crowded` (% of households in housing not suitable for
    their size), `degree` (% of people aged 25–64 with a bachelor's degree or higher),
    `moved1`, `moved5` (% who moved in the past year, five years), `imm_recent` (% who
    immigrated in the five years before the census), `age0_14`, `age65` (% of the
    population): the same columns, suffixed by census year: `<m>_2021`,
    `<m>_2021_pctl`, `<m>_2016`, `<m>_2016_pctl`, `<m>_change`, `<m>_change_pctl`.
  - For `value` (median value of owned dwellings), `own_cost` and `rent` (median
    monthly shelter costs of owners, renters): `<m>_2021`, `<m>_2021_pctl`, `<m>_2016`,
    `<m>_2016_pctl`, `<m>_change` (nominal dollars), `<m>_change_real` (2021 dollars,
    2016 value × `factor_census` in `breaks.json`) and `<m>_change_pctl`.
  - Empty cells: suppressed or not published, or (for the 2015/2016 and change
    columns) no boundary-identical 2016 DA.
- `/data/toronto_da_income_2016.csv`: 3,702 DAs on 2016 boundaries: `dauid`, `nbhd_id`,
  `nbhd`, `nbhd2`, `pop16`, `hh`, `same_boundary_2021`, and for each measure its 2016
  Census value and percentile (`<m>_2015`, `<m>_2015_pctl` for the income measures,
  `<m>_2016`, `<m>_2016_pctl` for the rest).
- `/data/toronto_da_income_2011.csv` (linked from the 2011 page): 3,685 DAs on 2011
  boundaries: `dauid`, `nbhd_id`, `nbhd`, `nbhd2`, `pop11`, `hh`, `same_boundary_2016`
  (1 if the DA is identical in 2016), and for each measure its value and percentile
  (`<m>_2010`, `<m>_2010_pctl` for the income measures, `<m>_2011`, `<m>_2011_pctl` for
  the rest). Empty cells: suppressed, a global non-response rate of 50% or more, or a DA
  absent from the NHS table.

### Data caveats

- **Income years are 2015 and 2020.** Each census asks about the previous calendar
  year. 2020 includes pandemic benefits, CERB among them, which raised low-end incomes,
  so part of the 2015→2020 change reflects temporary benefits. This matters most for the
  low-income rate, which fell from 20.2% to 13.2% for the City of Toronto, and the share
  of income from transfers, which rose from 9.4% to 15.5%. It also lowers 2021's
  shelter-cost burden, which is measured against 2020 income.
- **Housing shares are estimates from the 25% sample, with randomly rounded counts.**
  In small DAs this makes them noisy, since a renter share can move several points by rounding
  alone. A computed share is capped at 100%.
- **Inflation.** The default change is in 2020 dollars for incomes and 2021 dollars for
  dwelling values and shelter costs, using Toronto's annual-average all-items CPI, under
  which prices rose 9.4% from 2015 to 2020 and 10.2% from 2016 to 2021. It is one price
  index for everyone and does not reflect each household's own costs, rent especially.
  The nominal option shows unadjusted dollars, in which a DA whose income merely kept pace
  with prices still gains.
- **Percentile change** compares a DA's rank among Toronto DAs in each census. Each
  year's percentiles are computed over that year's own set of DAs.
- **Residents change.** A DA's population turns over between censuses, new towers
  especially, so a change describes the place, not the same people.
- **Suppression.** StatCan suppresses figures for DAs with small populations or
  data-quality problems. For median incomes, that is 68 Toronto DAs in 2021, and 23 for
  household and 66 for individual income in 2016. For the other measures it is 16-100
  DAs, and the legend gives each count. They are drawn hatched grey, never as zero.
- **Rounding.** StatCan publishes income medians rounded, more coarsely as values grow.
  In this data, they are multiples of $1,000 above $80,000 and finer steps of $100–$200
  below, so many DAs tie. 2016 medians are not rounded. Quantile classes and percentile ranks
  are computed on the published values, so small changes (the "within ±$2k" / ±$1k /
  ±3 pts class) are within rounding noise.
- **Medians of DAs.** Each DA counts once in the classes and percentiles regardless
  of population. The city-wide figures shown are StatCan's own City of Toronto medians –
  a household total of $65,829 in 2015 and $84,000 in 2020 – which differ from the median
  of DA medians.
- **Visual weight.** Large, sparsely populated DAs, such as industrial land, parks and the
  airport, take up more of the map than their population warrants.
- "Individual" measures cover people aged 15+ in private households who had income.
- **Search reflects census geography, not current addresses exactly.** Addresses are a
  2026 City snapshot placed in 2021 DAs. New buildings may sit in DAs whose 2021
  population was different, and a handful of points lie within metres of a DA edge.
- **Neighbourhoods** are the City's 158 social-planning neighbourhoods, used only as a
  locator, not a census geography.

### Sources and licence

Statistics Canada, Census Profile, 2021 Census of Population (98-316-X2021001) and
2016 Census of Population (98-316-X2016001); 2021 and 2016 dissemination area
cartographic boundary files (92-160-X); 2021 dissemination area correspondence file
(92-156-X). Contains
information licensed under the
[Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada).
2021 forward sortation area boundary file, when used for the FSA overlay; Consumer Price
Index, table 18-10-0005-01.
City of Toronto Open Data: Neighbourhoods, City Wards, Address Points (Municipal) and
Centreline Intersection file. Contains information licensed under the
[Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/).
Basemap: Protomaps (BSD-3-Clause style code, ODbL data), data © OpenStreetMap contributors;
label fonts Noto Sans (SIL OFL).
