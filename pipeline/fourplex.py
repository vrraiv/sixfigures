"""Homes proposed in multiplex projects and residential lots by zone, neighbourhood and ward:
the Fourplex experiment's tables.

    python pipeline/fourplex.py

Reads pipeline/multiplex/projects.csv (multiplex.py: the Housing page's list of
houseplex projects of three to six units), the City's building permit files (for
the homes each project adds, two placebo series and the dates of first
applications), its municipal address points, its Zoning By-law 569-2013 map and
web/public/insights.json, and writes pipeline/fourplex/:

  neighbourhoods.csv  the 158 neighbourhoods in insights.json's order: nbhd_id,
                      name, arm, land_lots, ch10_lots, rd_lots, rs_lots, rt_lots,
                      rm_lots, r_lots, unlocked_lots and dose (unlocked / ch10)
  wards.csv           the 25 wards ("01" to "25"): the same lot counts, arm and
                      dose
  by_zone_month.csv   arm, zone, month, then each series' homes (or projects):
                      every arm ("four", "six", "early"), zone ("RD", "RS", "RT",
                      "RM", "R", "other") and whole month from START
  by_nbhd_month.csv   nbhd_id, ch10 (1 in Chapter 10, 0 outside), month, then each
                      series (non-zero rows; manifest.json lists all whole months)
  by_ward_month.csv   ward, ch10, month, then each series (non-zero rows)
  manifest.json       retrieval dates, months covered, lot and project placement
                      rates, and how first applications were dated

On 10-12 May 2023 City Council amended Zoning By-law 569-2013 (By-law 474-2023,
with Official Plan Amendment 649, By-law 473-2023) to allow duplexes, triplexes
and fourplexes as of right across all five Chapter 10 low-rise residential zones:
  RD  Residential Detached       before: detached house only (unlocked)
  RS  Residential Semi-Detached  before: detached or semi-detached only (unlocked)
  RT  Residential Townhouse      before: townhouses, detached, semi (unlocked)
  RM  Residential Multiple       before: duplexes, triplexes, fourplexes allowed
                                 (some u2/u3 caps raised to u4)
  R   Residential                before: duplexes, triplexes, fourplexes allowed

Lots are municipal parcel addresses (ADDRESS_CLASS_DESC == "Land") placed in 2021
DAs and the 158 neighbourhoods with places.py, and in zones by point-in-polygon
against Zoning Area - 4326.gpkg. Permits are counted and dated by the same rules
as sixplex.py (events, origins, added, proposals), so the two experiments count
the same homes on the same dates.

Whole months only: from START (2019-01, four years before the transition quarter)
to projects.csv's last whole month.
"""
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


def arm_of(ward: str) -> str:
    if ward in S.SIX:
        return "six"
    if ward in S.EARLY:
        return "early"
    return "four"


def street_key(name: pd.Series, kind: pd.Series, direction: pd.Series) -> pd.Series:
    clean = lambda s: s.fillna("").astype(str).str.strip().str.upper()  # noqa: E731
    return clean(name) + "|" + clean(kind) + "|" + clean(direction)


def load_addresses_and_zones() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict]:
    """Place all municipal address points in 2021 DAs/neighbourhoods and in
    Zoning By-law 569-2013 polygons. Returns:
      by_id    unique ADDRESS_POINT_ID -> nbhd_id, ward, zone
      by_addr  unique street address key -> nbhd_id, ward, zone
      land     Land parcel addresses inside Toronto DAs (one row per parcel address)
      info     summary counts for manifest.json
    """
    usecols = ["ADDRESS_POINT_ID", "ADDRESS_CLASS_DESC", "LO_NUM", "LINEAR_NAME",
               "LINEAR_NAME_TYPE", "LINEAR_NAME_DIR", "WARD", "geometry"]
    a = pd.read_csv(ADDRESSES, dtype=str, usecols=usecols)
    if missing := set(usecols) - set(a.columns):
        sys.exit(f"{ADDRESSES.name}: columns missing {sorted(missing)}")
    coords = a.pop("geometry").str.extract(r"\[(-?\d+\.\d+),\s*(-?\d+\.\d+)\]")
    a["lon"], a["lat"] = coords[0].astype(float), coords[1].astype(float)
    a["ward"] = a.WARD.fillna("").str.extract(r"(\d+)", expand=False).str.zfill(2)
    a.loc[~a.ward.isin([f"{w:02d}" for w in range(1, 26)]), "ward"] = pd.NA

    a = places.place(a)

    z = gpd.read_file(ZONING, columns=["ZBL_CHAPT", "ZN_ZONE"])
    if z.empty or {"ZBL_CHAPT", "ZN_ZONE"} - set(z.columns):
        sys.exit(f"{ZONING.name}: expected ZBL_CHAPT and ZN_ZONE columns")
    z = z.to_crs(places.METRIC_CRS)
    pts = gpd.GeoDataFrame(a[[]], geometry=gpd.points_from_xy(a.lon, a.lat), crs=4326).to_crs(places.METRIC_CRS)
    joined = gpd.sjoin(pts, z, how="left", predicate="within")
    joined = joined[~joined.index.duplicated()]

    ch10 = (joined.ZBL_CHAPT == "10") & joined.ZN_ZONE.isin(CH10_ZONES)
    a["zone"] = joined.ZN_ZONE.where(ch10, "other")
    unlisted = joined.ZN_ZONE.isna()

    a["addr_key"] = a.LO_NUM.fillna("").str.strip() + " " + street_key(a.LINEAR_NAME, a.LINEAR_NAME_TYPE, a.LINEAR_NAME_DIR)
    by_id = a.drop_duplicates("ADDRESS_POINT_ID").set_index("ADDRESS_POINT_ID")[["nbhd_id", "ward", "zone"]]
    by_addr = a.drop_duplicates("addr_key").set_index("addr_key")[["nbhd_id", "ward", "zone"]]

    land = a[(a.ADDRESS_CLASS_DESC == "Land") & a.nbhd_id.notna() & a.ward.notna()].copy()
    land["nbhd_id"] = land.nbhd_id.astype(int)
    land["unlisted"] = unlisted.reindex(land.index).fillna(True)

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
    # Each neighbourhood's dominant arm among its Land lots (all lots if no Ch. 10 lots)
    nb_arm = (land[land.zone != "other"].groupby("nbhd_id").arm.agg(lambda s: s.value_counts().index[0])
              .combine_first(land.groupby("nbhd_id").arm.agg(lambda s: s.value_counts().index[0])))
    nb.insert(1, "name", nb.nbhd_id.map(nb_names))
    nb.insert(2, "arm", nb.nbhd_id.map(nb_arm).fillna("six"))

    wg = gpd.read_file(WARDS)[["AREA_SHORT_CODE", "AREA_NAME"]]
    wg["ward"] = wg.AREA_SHORT_CODE.astype(int).map("{:02d}".format)
    w_codes = [f"{w:02d}" for w in range(1, 26)]
    w_names = dict(zip(wg.ward, wg.AREA_NAME))
    if len(w_names) != 25:
        sys.exit(f"{WARDS.name}: expected 25 wards, got {len(w_names)}")
    wards = summarize(land, "ward", w_codes).reset_index()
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


def build_tables(p: pd.DataFrame, rows: pd.DataFrame, app_loc_src: pd.DataFrame, by_id: pd.DataFrame, by_addr: pd.DataFrame, months: list[str]) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict]:
    """Build by_zone_month, by_nbhd_month and by_ward_month across `months`."""
    loc_app = locate_permits(app_loc_src, by_id, by_addr)
    p = p.copy()
    p["zone"] = p.app_no.map(loc_app["zone"]).fillna("other")
    p["matched_zone"] = p.app_no.map(loc_app["matched"]).fillna(False)
    # Use projects.csv's nbhd_id (from multiplex.py), falling back to permit address lookup if missing
    fallback_nb = p.app_no.map(loc_app["addr_nbhd"])
    p["nbhd_id"] = p.nbhd_id.where(p.nbhd_id.notna(), fallback_nb)
    p["arm"] = p.ward.map(arm_of)
    p["ch10"] = (p.zone != "other").astype(int)

    placed_share = float((p.nbhd_id.notna() & p.matched_zone).mean())
    if placed_share < MIN_PLACED:
        sys.exit(f"only {placed_share:.1%} of multiplex projects matched an address/zone (expected {MIN_PLACED:.0%})")

    info = p.set_index("app_no")

    def homes(sub: pd.DataFrame) -> pd.DataFrame:
        ev = S.added(sub, rows)
        return ev.join(info[["ward", "arm", "nbhd_id", "zone", "ch10", "size", "sized", "units_first"]], on="app_no")

    alive = p[p.status != "dropped"]
    ev = homes(alive)
    big = (ev["size"] == "5-6") & ((ev.units_first >= S.BIG) | (ev.date >= ev.sized))
    bldg = S.proposals(alive).join(info[["ward", "arm", "nbhd_id", "zone", "ch10"]], on="permit")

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

    # Placebo permit events (suites and new detached houses)
    placebo_rows = rows[rows.kind.notna() & rows.ward.notna() & ~rows.dead].copy()
    p_first = placebo_rows.drop_duplicates("permit", keep="last").set_index("permit")
    p_loc = locate_permits(p_first, by_id, by_addr)
    p_meta = pd.DataFrame({
        "ward": p_first.ward,
        "arm": p_first.ward.map(arm_of),
        "nbhd_id": p_loc.addr_nbhd,
        "zone": p_loc.zone,
        "ch10": (p_loc.zone != "other").astype(int),
        "kind": p_first.kind,
    })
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
    by_nbhd = aggregate(["nbhd_id", "ch10", "month"], drop_missing_nbhd=True)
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
        "suites_nbhd_match_share": round(float(p_meta[p_meta.kind == "suite"].nbhd_id.notna().mean()), 4),
        "houses_nbhd_match_share": round(float(p_meta[p_meta.kind == "house"].nbhd_id.notna().mean()), 4),
    }
    return by_zone, by_nbhd, by_ward, counts


def main() -> int:
    need = [S.PROJECTS, S.PROJECTS_MANIFEST, *(RAW / n for n in S.P.FILES.values()), ADDRESSES, ZONING, WARDS, INSIGHTS]
    for f in need:
        if not f.exists():
            sys.exit(f"{f} is missing (make multiplex; python pipeline/download.py --toronto {f.name})")
    source = json.loads(S.PROJECTS_MANIFEST.read_text(encoding="utf-8"))
    months = S.whole_months(source["last_month"], start=START)

    print("Loading address points and Zoning By-law 569-2013 polygons...")
    by_id, by_addr, land, lot_info = load_addresses_and_zones()
    nb, wards = area_tables(land)

    print("Loading building permits and multiplex projects...")
    rows, origin, dating = S.permit_rows()
    p_raw = pd.read_csv(S.PROJECTS, dtype={"ward": str}, parse_dates=["applied", "sized"])
    req_cols = {"app_no", "applied", "sized", "units_first", "units", "size", "work", "status", "ward", "nbhd_id"}
    if missing := req_cols - set(p_raw.columns):
        sys.exit(f"{S.PROJECTS}: columns missing {sorted(missing)}")
    p, moved = S.projects(origin)
    p["nbhd_id"] = p_raw["nbhd_id"]
    m_df = M.load()
    m_bldg = m_df[m_df.PERMIT_TYPE.isin(M.BUILDING) & m_df.STRUCTURE_TYPE.str.match(M.STRUCTURE) & m_df.app_no.isin(p.app_no)]
    app_loc_src = m_bldg.sort_values(["app_no", "rev", "applied"]).drop_duplicates("app_no", keep="last").set_index("app_no")

    by_zone, by_nbhd, by_ward, counts = build_tables(p, rows, app_loc_src, by_id, by_addr, months)

    OUT.mkdir(exist_ok=True)
    nb.to_csv(OUT / "neighbourhoods.csv", index=False, lineterminator="\n")
    wards.to_csv(OUT / "wards.csv", index=False, lineterminator="\n")
    by_zone.to_csv(OUT / "by_zone_month.csv", index=False, lineterminator="\n")
    by_nbhd.to_csv(OUT / "by_nbhd_month.csv", index=False, lineterminator="\n")
    by_ward.to_csv(OUT / "by_ward_month.csv", index=False, lineterminator="\n")

    manifest = {
        "retrieved": dt.date.today().isoformat(),
        "projects_retrieved": source["retrieved"],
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
        print(f"  {k}: {v:,}" if isinstance(v, int) else f"  {k}: {v}")
    print(f"wrote tables to {OUT}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
