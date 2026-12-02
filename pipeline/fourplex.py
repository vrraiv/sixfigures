"""Homes proposed in multiplex projects and residential lots by zone, neighbourhood and ward:
the Fourplex experiment's tables.

    python pipeline/fourplex.py                  # recount permit series (keeps locked lot tables if present)
    python pipeline/fourplex.py --recount-lots   # rebuild neighbourhoods.csv and wards.csv from scratch

Reads pipeline/multiplex/projects.csv (multiplex.py: the Housing page's list of
houseplex projects of three to six units), the City's building permit files (for
the homes each project adds, two placebo series and the dates of first
applications), its municipal address points, its Zoning By-law 569-2013 map and
web/public/insights.json, and writes pipeline/fourplex/:

  neighbourhoods.csv  the 158 neighbourhoods in insights.json's order: nbhd_id,
                      name, ward, arm, land_lots, ch10_lots, rd_lots, rs_lots,
                      rt_lots, rm_lots, r_lots, unlocked_lots and dose
  wards.csv           the 25 wards ("01" to "25"): the same lot counts, arm and
                      dose
  by_zone_month.csv   arm, zone, month, then each series' homes (or projects):
                      every arm ("four", "six", "early"), zone ("RD", "RS", "RT",
                      "RM", "R", "other") and whole month from START
  by_nbhd_month.csv   nbhd_id, zone_group ("unlocked", "R", "RM", "other"), month,
                      then each series (non-zero rows; manifest.json lists all
                      whole months)
  by_ward_month.csv   ward, ch10 (1 in Chapter 10, 0 outside), month, then each
                      series (non-zero rows)
  manifest.json       retrieval dates, months covered, lot and project placement
                      rates, and how first applications were dated

With existing neighbourhoods.csv and wards.csv on disk, a plain run (or `--refresh`)
keeps those baseline lot tables and lot metadata fixed as of `lots_fixed` so that
address-file updates do not drift the baseline denominators; pass `--recount-lots`
to recompute them from current address points and zoning polygons.

On 10-12 May 2023 City Council amended Zoning By-law 569-2013 (By-law 474-2023,
with Official Plan Amendment 649, By-law 473-2023) to allow duplexes, triplexes
and fourplexes as of right across all five Chapter 10 low-rise residential zones:
  RD  Residential Detached       before: detached house only (unlocked)
  RS  Residential Semi-Detached  before: detached or semi-detached only (unlocked)
  RT  Residential Townhouse      before: townhouses, detached, semi (unlocked)
  RM  Residential Multiple       before: duplexes, triplexes, fourplexes listed
                                 (many polygons carried u2/u3 unit caps or FSI caps)
  R   Residential                before: duplexes, triplexes, fourplexes listed

Lots are municipal parcel addresses (ADDRESS_CLASS_DESC == "Land") placed in 2021
DAs and the 158 neighbourhoods with places.py, and in zones by point-in-polygon
against Zoning Area - 4326.gpkg. Permits are counted and dated by the same rules
as sixplex.py (events, origins, added, proposals).

Whole months only: from START (2019-01, four years before the transition quarter)
to projects.csv's last whole month.
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path

import geopandas as gpd
import pandas as pd

import multiplex as M
import places
import sixplex as S

HERE = Path(__file__).parent
RAW = HERE / "raw"
OUT = HERE / "fourplex"
INSIGHTS = HERE.parent / "web" / "public" / "insights.json"
ADDRESSES = RAW / "toronto_address_points_4326.csv"
ZONING = RAW / "toronto_zoning_4326.gpkg"
WARDS = RAW / "toronto_wards_4326.geojson"
START = "2019-01"
CH10_ZONES = ("RD", "RS", "RT", "RM", "R")
UNLOCKED = ("RD", "RS", "RT")
ZONES = (*CH10_ZONES, "other")
ARMS = ("four", "six", "early")
SERIES = ["plex_homes", "plex_projects", "small_homes", "big_homes",
          "filed_homes", "issued_homes", "new_homes", "building_homes",
          "suites_homes", "houses_homes"]
MIN_PLACED = 0.99
MIN_PLACEBO_PLACED = 0.95


def arm_of(ward: str) -> str:
    if ward in S.SIX:
        return "six"
    if ward in S.EARLY:
        return "early"
    return "four"


def zone_group_of(zone: pd.Series) -> pd.Series:
    return zone.map({"RD": "unlocked", "RS": "unlocked", "RT": "unlocked", "R": "R", "RM": "RM"}).fillna("other")


def street_key(name: pd.Series, kind: pd.Series, direction: pd.Series) -> pd.Series:
    clean = lambda s: s.fillna("").astype(str).str.strip().str.upper()  # noqa: E731
    return clean(name) + "|" + clean(kind) + "|" + clean(direction)


def load_addresses_and_zones() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict]:
    """Place all municipal address points in 2021 DAs/neighbourhoods and in
    Zoning By-law 569-2013 polygons. Returns by_id, by_addr, land and info."""
    usecols = ["ADDRESS_POINT_ID", "ADDRESS_CLASS_DESC", "LO_NUM", "LINEAR_NAME",
               "LINEAR_NAME_TYPE", "LINEAR_NAME_DIR", "WARD", "geometry"]
    avail = set(pd.read_csv(ADDRESSES, nrows=0).columns)
    if missing := set(usecols) - avail:
        sys.exit(f"{ADDRESSES.name}: columns missing {sorted(missing)}")
    a = pd.read_csv(ADDRESSES, dtype=str, usecols=usecols)
    coords = a.pop("geometry").str.extract(r"\[(-?\d+\.\d+),\s*(-?\d+\.\d+)\]")
    a["lon"], a["lat"] = coords[0].astype(float), coords[1].astype(float)
    a["ward"] = a.WARD.fillna("").str.extract(r"(\d+)", expand=False).str.zfill(2)
    a.loc[~a.ward.isin([f"{w:02d}" for w in range(1, 26)]), "ward"] = pd.NA

    a = places.place(a)

    z_cols = ["_id", "ZBL_CHAPT", "ZN_ZONE"]
    z = gpd.read_file(ZONING)
    if z.empty or {"ZBL_CHAPT", "ZN_ZONE"} - set(z.columns):
        sys.exit(f"{ZONING.name}: expected ZBL_CHAPT and ZN_ZONE columns")
    if "_id" in z.columns:
        z = z.sort_values("_id").reset_index(drop=True)
    z = z[[c for c in z_cols if c in z.columns] + ["geometry"]].to_crs(places.METRIC_CRS)

    pts = gpd.GeoDataFrame(a[[]], geometry=gpd.points_from_xy(a.lon, a.lat), crs=4326).to_crs(places.METRIC_CRS)
    joined = gpd.sjoin(pts, z, how="left", predicate="within")
    # Deterministic tie-break if two polygons ever overlap: smallest _id / polygon index wins
    if "_id" in joined.columns:
        joined = joined.sort_values("_id")
    joined = joined[~joined.index.duplicated()]

    ch10 = (joined.ZBL_CHAPT.astype(str).str.strip() == "10") & joined.ZN_ZONE.isin(CH10_ZONES)
    a["zone"] = joined.ZN_ZONE.where(ch10, "other")
    unlisted = joined.ZN_ZONE.isna()

    a["addr_key"] = a.LO_NUM.fillna("").str.strip() + " " + street_key(a.LINEAR_NAME, a.LINEAR_NAME_TYPE, a.LINEAR_NAME_DIR)
    by_id = a.drop_duplicates("ADDRESS_POINT_ID").set_index("ADDRESS_POINT_ID")[["nbhd_id", "ward", "zone"]]
    by_addr = a.drop_duplicates("addr_key").set_index("addr_key")[["nbhd_id", "ward", "zone"]]

    land = a[(a.ADDRESS_CLASS_DESC == "Land") & a.nbhd_id.notna() & a.ward.notna()].copy()
    land["nbhd_id"] = land.nbhd_id.astype(int)
    land["unlisted"] = unlisted.reindex(land.index).fillna(True)

    zone_counts = land.zone.value_counts()
    if dead_zones := [zc for zc in CH10_ZONES if zone_counts.get(zc, 0) == 0]:
        sys.exit(f"{ZONING.name}: Chapter 10 zones with 0 Land lots: {dead_zones}; check ZBL_CHAPT / ZN_ZONE format")

    info = {
        "address_points": int(len(a)),
        "land_lots_in_toronto": int(len(land)),
        "ch10_lots_in_toronto": int((land.zone != "other").sum()),
        "unlocked_lots_in_toronto": int(land.zone.isin(UNLOCKED).sum()),
        "land_lots_outside_569_2013": int(land.unlisted.sum()),
        "zoning_polygons": int(len(z)),
    }
    return by_id, by_addr, land, info


def area_tables(land: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Lot counts and zoning dose by neighbourhood (158) and by ward (25)."""
    insights = json.loads(INSIGHTS.read_text(encoding="utf-8"))
    nb_list = insights["nbhd"]
    nb_ids = [int(n["id"]) for n in nb_list]
    nb_names = {int(n["id"]): n["name"] for n in nb_list}

    land = land.assign(arm=land.ward.map(arm_of))

    def summarize(df: pd.DataFrame, key: str, all_keys: list) -> pd.DataFrame:
        ztab = df.groupby([key, "zone"]).size().unstack(fill_value=0).reindex(index=all_keys, columns=list(ZONES), fill_value=0)
        out = pd.DataFrame(index=all_keys)
        out.index.name = key
        out["land_lots"] = ztab.sum(axis=1).astype(int)
        for z in CH10_ZONES:
            out[f"{z.lower()}_lots"] = ztab[z].astype(int)
        out["ch10_lots"] = out[[f"{z.lower()}_lots" for z in CH10_ZONES]].sum(axis=1).astype(int)
        out["unlocked_lots"] = out[[f"{z.lower()}_lots" for z in UNLOCKED]].sum(axis=1).astype(int)
        out["dose"] = (out.unlocked_lots / out.ch10_lots.where(out.ch10_lots > 0)).round(6)
        return out

    nb = summarize(land, "nbhd_id", nb_ids).reset_index()
    if (nb.land_lots == 0).any():
        empty = nb.loc[nb.land_lots == 0, "nbhd_id"].tolist()
        sys.exit(f"neighbourhoods with 0 Land parcel addresses: {empty}")

    # Dominant ward and arm among each neighbourhood's Chapter 10 lots (all Land lots where ch10_lots == 0)
    mode = lambda s: s.value_counts().index[0]  # noqa: E731
    nb_ward = (land[land.zone != "other"].groupby("nbhd_id").ward.agg(mode)
               .combine_first(land.groupby("nbhd_id").ward.agg(mode)))
    nb_arm = (land[land.zone != "other"].groupby("nbhd_id").arm.agg(mode)
              .combine_first(land.groupby("nbhd_id").arm.agg(mode)))
    if nb_ward.reindex(nb_ids).isna().any() or nb_arm.reindex(nb_ids).isna().any():
        sys.exit("could not assign every neighbourhood a dominant ward and arm")
    nb.insert(1, "name", nb.nbhd_id.map(nb_names))
    nb.insert(2, "ward", nb.nbhd_id.map(nb_ward))
    nb.insert(3, "arm", nb.nbhd_id.map(nb_arm))

    wg = gpd.read_file(WARDS)[["AREA_SHORT_CODE", "AREA_NAME"]]
    wg["ward"] = wg.AREA_SHORT_CODE.astype(int).map("{:02d}".format)
    w_codes = [f"{w:02d}" for w in range(1, 26)]
    w_names = dict(zip(wg.ward, wg.AREA_NAME))
    if len(w_names) != 25:
        sys.exit(f"{WARDS.name}: expected 25 wards, got {len(w_names)}")
    wards = summarize(land, "ward", w_codes).reset_index()
    if (wards.ch10_lots == 0).any():
        sys.exit("a ward has 0 Chapter 10 residential lots")
    wards.insert(1, "name", wards.ward.map(w_names))
    wards.insert(2, "arm", wards.ward.map(arm_of))
    return nb, wards


def locate_permits(df: pd.DataFrame, by_id: pd.DataFrame, by_addr: pd.DataFrame) -> pd.DataFrame:
    """Attach addr_nbhd, addr_ward and zone to permit rows via GEO_ID, then street address."""
    gid = df.GEO_ID.fillna("").astype(str).str.strip().str.replace(r"\.0$", "", regex=True)
    hit = gid.isin(by_id.index)
    num = df.STREET_NUM.fillna("").astype(str).str.extract(r"^\s*(\d+)", expand=False).fillna("")
    key = num + " " + street_key(df.STREET_NAME, df.STREET_TYPE, df.STREET_DIRECTION)
    hit2 = ~hit & key.isin(by_addr.index)

    out = pd.DataFrame(index=df.index, columns=["addr_nbhd", "addr_ward", "zone"])
    out["zone"] = "other"
    if hit.any():
        m = by_id.loc[gid[hit]]
        out.loc[hit, ["addr_nbhd", "addr_ward", "zone"]] = m[["nbhd_id", "ward", "zone"]].to_numpy()
    if hit2.any():
        m = by_addr.loc[key[hit2]]
        out.loc[hit2, ["addr_nbhd", "addr_ward", "zone"]] = m[["nbhd_id", "ward", "zone"]].to_numpy()
    out["matched"] = hit | hit2
    return out


def build_tables(p: pd.DataFrame, rows: pd.DataFrame, app_loc_src: pd.DataFrame,
                 by_id: pd.DataFrame, by_addr: pd.DataFrame, months: list[str]) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict]:
    """Build by_zone_month, by_nbhd_month and by_ward_month across `months`."""
    loc_app = locate_permits(app_loc_src, by_id, by_addr)
    p = p.copy()
    p["zone"] = p.app_no.map(loc_app["zone"]).fillna("other")
    p["zone_group"] = zone_group_of(p["zone"])
    p["matched_zone"] = p.app_no.map(loc_app["matched"]).fillna(False)
    fallback_nb = p.app_no.map(loc_app["addr_nbhd"])
    p["nbhd_id"] = p.nbhd_id.where(p.nbhd_id.notna(), fallback_nb)
    p["arm"] = p.ward.map(arm_of)
    p["ch10"] = (p.zone != "other").astype(int)

    placed_share = float((p.nbhd_id.notna() & p.matched_zone).mean())
    if placed_share < MIN_PLACED:
        sys.exit(f"only {placed_share:.1%} of multiplex projects matched an address/zone (expected {MIN_PLACED:.0%})")

    info = p.set_index("app_no")
    meta_cols = ["ward", "arm", "nbhd_id", "zone", "zone_group", "ch10"]

    def homes(sub: pd.DataFrame) -> pd.DataFrame:
        ev = S.added(sub, rows)
        return ev.join(info[[*meta_cols, "size", "sized", "units_first"]], on="app_no")

    alive = p[p.status != "dropped"]
    ev = homes(alive)
    big = (ev["size"] == "5-6") & ((ev.units_first >= S.BIG) | (ev.date >= ev.sized))
    bldg = S.proposals(alive).join(info[meta_cols], on="permit")

    events_map = {
        "plex_homes": (ev, "homes"),
        "plex_projects": (ev, "first"),
        "small_homes": (ev[~big], "homes"),
        "big_homes": (ev[big], "homes"),
        "filed_homes": (homes(p), "homes"),
        "issued_homes": (homes(alive[alive.status == "issued"]), "homes"),
        "new_homes": (homes(alive[alive.work == "new"]), "homes"),
        "building_homes": (bldg, "homes"),
    }

    placebo_rows = rows[rows.kind.notna() & rows.ward.notna() & ~rows.dead].copy()
    p_first = placebo_rows.drop_duplicates("permit", keep="last").set_index("permit")
    p_loc = locate_permits(p_first, by_id, by_addr)
    p_meta = pd.DataFrame({
        "ward": p_first.ward,
        "arm": p_first.ward.map(arm_of),
        "nbhd_id": p_loc.addr_nbhd,
        "zone": p_loc.zone,
        "zone_group": zone_group_of(p_loc.zone),
        "ch10": (p_loc.zone != "other").astype(int),
        "kind": p_first.kind,
    })
    suites_match = float(p_meta[p_meta.kind == "suite"].nbhd_id.notna().mean())
    houses_match = float(p_meta[p_meta.kind == "house"].nbhd_id.notna().mean())
    for label_p, rate_p in (("suites", suites_match), ("houses", houses_match)):
        if rate_p < MIN_PLACEBO_PLACED:
            sys.exit(f"only {rate_p:.1%} of {label_p} placebo permits matched a neighbourhood (expected {MIN_PLACEBO_PLACED:.0%})")

    for name, k in (("suites_homes", "suite"), ("houses_homes", "house")):
        sub = placebo_rows[placebo_rows.kind == k]
        pev = S.events(sub[["permit", "rev", "applied", "units", "origin"]]).join(p_meta, on="permit")
        events_map[name] = (pev, "homes")

    month_set = set(months)

    def aggregate(group_cols: list[str], full_index: pd.MultiIndex | None = None, drop_missing_nbhd: bool = False) -> pd.DataFrame:
        cols = {}
        for s_name in SERIES:
            d, val_col = events_map[s_name]
            d = d.assign(month=d.date.dt.to_period("M").astype(str))
            d = d[d.month.isin(month_set)]
            if drop_missing_nbhd:
                d = d[d.nbhd_id.notna()].assign(nbhd_id=lambda x: x.nbhd_id.astype(int))
            cols[s_name] = d.groupby(group_cols)[val_col].sum()
        if full_index is not None:
            res = pd.DataFrame({k: v.reindex(full_index, fill_value=0) for k, v in cols.items()})
        else:
            res = pd.DataFrame(cols).fillna(0)
            res = res[(res != 0).any(axis=1)].sort_index()
        return res[SERIES].astype(int).reset_index()

    zone_idx = pd.MultiIndex.from_product([ARMS, ZONES, months], names=["arm", "zone", "month"])
    by_zone = aggregate(["arm", "zone", "month"], full_index=zone_idx)
    by_nbhd = aggregate(["nbhd_id", "zone_group", "month"], drop_missing_nbhd=True)
    by_ward = aggregate(["ward", "ch10", "month"])

    seen = ev[ev.date.dt.to_period("M").astype(str).isin(month_set)]
    ch10_seen = seen[seen.ch10 == 1]
    counts = {
        "projects_counted": int(seen.app_no.nunique()),
        "projects_in_ch10": int(ch10_seen.app_no.nunique()),
        "homes_counted": int(seen.homes.sum()),
        "homes_in_ch10": int(ch10_seen.homes.sum()),
        "homes_without_nbhd": int(seen[seen.nbhd_id.isna()].homes.sum()),
        "project_zone_match_share": round(placed_share, 4),
        "suites_nbhd_match_share": round(suites_match, 4),
        "houses_nbhd_match_share": round(houses_match, 4),
    }
    return by_zone, by_nbhd, by_ward, counts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--refresh", action="store_true",
                    help="recount permit series while keeping existing lot tables fixed (default when present)")
    ap.add_argument("--recount-lots", action="store_true",
                    help="recompute neighbourhoods.csv and wards.csv from current address points and zoning")
    args = ap.parse_args()

    need = [S.PROJECTS, S.PROJECTS_MANIFEST, *(RAW / n for n in S.P.FILES.values()), ADDRESSES, ZONING, WARDS, INSIGHTS]
    for f in need:
        if not f.exists():
            sys.exit(f"{f} is missing (make multiplex; python pipeline/download.py --toronto {f.name})")
    source = json.loads(S.PROJECTS_MANIFEST.read_text(encoding="utf-8"))
    months = S.whole_months(source["last_month"], start=START)

    print("Loading address points and Zoning By-law 569-2013 polygons...")
    by_id, by_addr, land, lot_info = load_addresses_and_zones()

    nb_file, w_file, m_file = OUT / "neighbourhoods.csv", OUT / "wards.csv", OUT / "manifest.json"
    keep_existing_lots = not args.recount_lots and nb_file.exists() and w_file.exists()
    prev_manifest = json.loads(m_file.read_text(encoding="utf-8")) if keep_existing_lots and m_file.exists() else {}
    if keep_existing_lots:
        nb = pd.read_csv(nb_file, dtype={"ward": str})
        wards = pd.read_csv(w_file, dtype={"ward": str})
        if len(nb) != 158 or len(wards) != 25 or "ward" not in nb.columns:
            sys.exit("existing neighbourhoods.csv or wards.csv has an unexpected layout; run with --recount-lots")
        lot_info = prev_manifest.get("lots", lot_info) | {
            "land_lots_in_toronto": int(nb.land_lots.sum()),
            "ch10_lots_in_toronto": int(nb.ch10_lots.sum()),
            "unlocked_lots_in_toronto": int(nb.unlocked_lots.sum()),
        }
        print("Keeping locked neighbourhoods.csv and wards.csv (pass --recount-lots to recompute).")
    else:
        nb, wards = area_tables(land)

    print("Loading building permits and multiplex projects...")
    rows, origin, dating = S.permit_rows()
    req_cols = {"app_no", "applied", "sized", "units_first", "units", "size", "work", "status", "ward", "nbhd_id"}
    avail_p = set(pd.read_csv(S.PROJECTS, nrows=0).columns)
    if missing := req_cols - avail_p:
        sys.exit(f"{S.PROJECTS}: columns missing {sorted(missing)}")
    p_raw = pd.read_csv(S.PROJECTS, dtype={"ward": str}, parse_dates=["applied", "sized"])
    p, moved = S.projects(origin)
    p["nbhd_id"] = p_raw["nbhd_id"]
    m_df = M.load()
    m_bldg = m_df[m_df.PERMIT_TYPE.isin(M.BUILDING) & m_df.STRUCTURE_TYPE.str.match(M.STRUCTURE) & m_df.app_no.isin(p.app_no)]
    app_loc_src = m_bldg.sort_values(["app_no", "rev", "applied"]).drop_duplicates("app_no", keep="last").set_index("app_no")

    by_zone, by_nbhd, by_ward, counts = build_tables(p, rows, app_loc_src, by_id, by_addr, months)

    OUT.mkdir(exist_ok=True)
    if not keep_existing_lots:
        nb.to_csv(nb_file, index=False, lineterminator="\n")
        wards.to_csv(w_file, index=False, lineterminator="\n")
    by_zone.to_csv(OUT / "by_zone_month.csv", index=False, lineterminator="\n")
    by_nbhd.to_csv(OUT / "by_nbhd_month.csv", index=False, lineterminator="\n")
    by_ward.to_csv(OUT / "by_ward_month.csv", index=False, lineterminator="\n")

    prev_lots_date = prev_manifest.get("lots_fixed") if keep_existing_lots else None
    manifest = {
        "retrieved": dt.date.today().isoformat(),
        "projects_retrieved": source["retrieved"],
        "lots_fixed": prev_lots_date or dt.date.today().isoformat(),
        "files": {
            **{n: (RAW / n).stat().st_size for n in S.P.FILES.values()},
            ADDRESSES.name: ADDRESSES.stat().st_size,
            ZONING.name: ZONING.stat().st_size,
        },
        "months": months,
        "lots": lot_info,
        "counted": counts | {"projects_dated_earlier_by_number": moved},
        "first_applications": dating,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")

    print(f"\nmonths {months[0]} to {months[-1]} ({len(months)} months; projects.csv retrieved {source['retrieved']})")
    for k, v in (lot_info | manifest["counted"]).items():
        print(f"  {k}: {v:,}" if isinstance(v, int) and not isinstance(v, bool) else f"  {k}: {v}")
    print(f"wrote tables to {OUT}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
