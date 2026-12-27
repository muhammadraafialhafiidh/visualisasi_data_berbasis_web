"""Build compact, verified JSON datasets for the CO2 & GHG dashboard.

Inputs (downloaded into raw_data/):
  - raw_data/ne_110m/ne_110m_admin_0_countries.shp
  - raw_data/owid-co2-data.csv

Outputs (served statically from data/):
  - data/world-countries.geojson  (Equal-ready WGS84 polygons, Antarctica excluded)
  - data/co2-data.json            (Compact columnar time series, 1960-2025)
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry import mapping

ROOT = Path(__file__).resolve().parent.parent
NE_PATH = ROOT / "raw_data" / "ne_110m" / "ne_110m_admin_0_countries.shp"
OWID_PATH = ROOT / "raw_data" / "owid-co2-data.csv"
OUT_GEO = ROOT / "data" / "world-countries.geojson"
OUT_DATA = ROOT / "data" / "co2-data.json"

YEAR_MIN = 1960
YEAR_MAX = 2025

CONTINENT_ID = {
    "Africa": "Afrika",
    "Asia": "Asia",
    "Europe": "Eropa",
    "North America": "Amerika Utara",
    "South America": "Amerika Selatan",
    "Oceania": "Oseania",
    "Antarctica": "Antarktika",
    "Seven seas (open ocean)": "Lainnya",
}

SPECIAL_ENTITIES = {
    "World": {"code": "OWID_WRL", "name": "Dunia", "type": "world"},
    "Asia": {"code": "OWID_ASI", "name": "Asia", "type": "continent"},
    "Europe": {"code": "OWID_EUR", "name": "Eropa", "type": "continent"},
    "North America": {"code": "OWID_NAM", "name": "Amerika Utara", "type": "continent"},
    "South America": {"code": "OWID_SAM", "name": "Amerika Selatan", "type": "continent"},
    "Africa": {"code": "OWID_AFR", "name": "Afrika", "type": "continent"},
    "Oceania": {"code": "OWID_OCE", "name": "Oseania", "type": "continent"},
    "European Union (27)": {"code": "OWID_EU27", "name": "Uni Eropa (27)", "type": "group"},
    "High-income countries": {"code": "OWID_HIC", "name": "Pendapatan Tinggi", "type": "income"},
    "Upper-middle-income countries": {
        "code": "OWID_UMC",
        "name": "Pendapatan Menengah Atas",
        "type": "income",
    },
    "Lower-middle-income countries": {
        "code": "OWID_LMC",
        "name": "Pendapatan Menengah Bawah",
        "type": "income",
    },
    "Low-income countries": {"code": "OWID_LIC", "name": "Pendapatan Rendah", "type": "income"},
}

EXTRA_NAME_ID = {
    "SGP": "Singapura",
    "HKG": "Hong Kong",
    "MAC": "Makau",
    "TWN": "Taiwan",
    "MDV": "Maladewa",
    "BRB": "Barbados",
    "BHR": "Bahrain",
    "MLT": "Malta",
    "MUS": "Mauritius",
    "SYC": "Seychelles",
    "CPV": "Tanjung Verde",
    "COM": "Komoro",
    "TON": "Tonga",
    "WSM": "Samoa",
    "KIR": "Kiribati",
    "MHL": "Kepulauan Marshall",
    "FSM": "Mikronesia",
    "PLW": "Palau",
    "NRU": "Nauru",
    "TUV": "Tuvalu",
    "AND": "Andorra",
    "MCO": "Monako",
    "SMR": "San Marino",
    "LIE": "Liechtenstein",
    "KOS": "Kosovo",
}

EXTRA_CONTINENT_ID = {
    "SGP": "Asia",
    "HKG": "Asia",
    "MAC": "Asia",
    "TWN": "Asia",
    "MDV": "Asia",
    "BHR": "Asia",
    "BRB": "Amerika Utara",
    "DMA": "Amerika Utara",
    "GRD": "Amerika Utara",
    "ATG": "Amerika Utara",
    "KNA": "Amerika Utara",
    "LCA": "Amerika Utara",
    "VCT": "Amerika Utara",
    "ABW": "Amerika Utara",
    "BMU": "Amerika Utara",
    "CUW": "Amerika Utara",
    "SXM": "Amerika Utara",
    "CYM": "Amerika Utara",
    "VGB": "Amerika Utara",
    "TCA": "Amerika Utara",
    "MSR": "Amerika Utara",
    "AIA": "Amerika Utara",
    "BLM": "Amerika Utara",
    "MAF": "Amerika Utara",
    "GLP": "Amerika Utara",
    "MTQ": "Amerika Utara",
    "BES": "Amerika Utara",
    "SPM": "Amerika Utara",
    "MLT": "Eropa",
    "AND": "Eropa",
    "MCO": "Eropa",
    "SMR": "Eropa",
    "LIE": "Eropa",
    "FRO": "Eropa",
    "GIB": "Eropa",
    "JEY": "Eropa",
    "GGY": "Eropa",
    "IMN": "Eropa",
    "KOS": "Eropa",
    "MUS": "Afrika",
    "SYC": "Afrika",
    "CPV": "Afrika",
    "COM": "Afrika",
    "STP": "Afrika",
    "SHN": "Afrika",
    "REU": "Afrika",
    "MYT": "Afrika",
    "GUF": "Amerika Selatan",
    "TON": "Oseania",
    "WSM": "Oseania",
    "KIR": "Oseania",
    "MHL": "Oseania",
    "FSM": "Oseania",
    "PLW": "Oseania",
    "NRU": "Oseania",
    "TUV": "Oseania",
    "COK": "Oseania",
    "NIU": "Oseania",
    "PYF": "Oseania",
    "WLF": "Oseania",
    "NCL": "Oseania",
    "GUM": "Oseania",
    "MNP": "Oseania",
    "ASM": "Oseania",
}

# Field order stored in each entity's rows array:
# [year, co2, co2_pc, cumulative_co2, share_global_co2, growth_prct,
#  coal_co2, oil_co2, gas_co2, cement_co2, flaring_co2, other_co2,
#  population, total_ghg, gdp_billion]
FIELDS = [
    "y",
    "co2",
    "pc",
    "cum",
    "sh",
    "gr",
    "coal",
    "oil",
    "gas",
    "cem",
    "flr",
    "oth",
    "pop",
    "ghg",
    "gdp",
]


def resolve_iso(row: pd.Series) -> str:
    for col in ("ISO_A3", "ISO_A3_EH", "ADM0_A3"):
        val = str(row.get(col, "") or "").strip()
        if val and val != "-99":
            return val
    return str(row.get("NAME", "")).strip()


def round_coords(coords, ndigits: int = 2):
    if isinstance(coords, (int, float)):
        return round(coords, ndigits)
    return [round_coords(c, ndigits) for c in coords]


def clean_num(val, ndigits: int = 2):
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return None
    v = float(val)
    if ndigits == 0:
        return int(round(v))
    return round(v, ndigits)


def build_geojson() -> tuple[dict[str, dict], dict]:
    gdf = gpd.read_file(NE_PATH)
    features = []
    ne_meta: dict[str, dict] = {}

    for _, row in gdf.iterrows():
        iso = resolve_iso(row)
        if iso == "ATA":
            continue
        geom = row.geometry
        if geom is None or geom.is_empty:
            continue

        name_id = str(row.get("NAME_ID") or row.get("NAME") or iso).strip()
        name_en = str(row.get("NAME") or iso).strip()
        cont_raw = str(row.get("CONTINENT") or "").strip()
        cont_id = CONTINENT_ID.get(cont_raw, cont_raw)

        # Normalize Indonesia / US / UK / China / Russia / etc. clean short display names
        display_overrides = {
            "CHN": "Tiongkok",
            "USA": "Amerika Serikat",
            "GBR": "Britania Raya",
            "RUS": "Rusia",
            "KOR": "Korea Selatan",
            "PRK": "Korea Utara",
            "TUR": "Turki",
            "ARE": "Uni Emirat Arab",
            "SAU": "Arab Saudi",
            "ZAF": "Afrika Selatan",
            "COD": "RD Kongo",
            "COG": "Kongo",
            "CAF": "Afrika Tengah",
            "DOM": "Republik Dominika",
            "CZE": "Ceko",
            "SVK": "Slowakia",
            "NLD": "Belanda",
            "DEU": "Jerman",
            "FRA": "Prancis",
            "ESP": "Spanyol",
            "ITA": "Italia",
            "POL": "Polandia",
            "PRT": "Portugal",
            "GRC": "Yunani",
            "SWE": "Swedia",
            "NOR": "Norwegia",
            "FIN": "Finlandia",
            "DNK": "Denmark",
            "BEL": "Belgia",
            "CHE": "Swiss",
            "AUT": "Austria",
            "HUN": "Hungaria",
            "ROU": "Rumania",
            "UKR": "Ukraina",
            "JPN": "Jepang",
            "PHL": "Filipina",
            "THA": "Thailand",
            "VNM": "Vietnam",
            "MYS": "Malaysia",
            "MMR": "Myanmar",
            "KHM": "Kamboja",
            "LAO": "Laos",
            "BRN": "Brunei",
            "TLS": "Timor-Leste",
            "EGY": "Mesir",
            "MAR": "Maroko",
            "DZA": "Aljazair",
            "TUN": "Tunisia",
            "LBY": "Libya",
            "ETH": "Etiopia",
            "NGA": "Nigeria",
            "GHA": "Ghana",
            "BRA": "Brasil",
            "ARG": "Argentina",
            "CHL": "Chili",
            "COL": "Kolombia",
            "PER": "Peru",
            "MEX": "Meksiko",
            "CAN": "Kanada",
            "AUS": "Australia",
            "NZL": "Selandia Baru",
            "PNG": "Papua Nugini",
            "IND": "India",
            "PAK": "Pakistan",
            "BGD": "Bangladesh",
            "LKA": "Sri Lanka",
            "IRN": "Iran",
            "IRQ": "Irak",
            "ISR": "Israel",
            "JOR": "Yordania",
            "KWT": "Kuwait",
            "QAT": "Qatar",
            "OMN": "Oman",
            "YEM": "Yaman",
            "KAZ": "Kazakhstan",
            "UZB": "Uzbekistan",
            "TKM": "Turkmenistan",
        }
        name_display = display_overrides.get(iso, name_id)

        geom_dict = mapping(geom)
        geom_dict["coordinates"] = round_coords(geom_dict["coordinates"], 2)

        features.append(
            {
                "type": "Feature",
                "id": iso,
                "properties": {
                    "iso": iso,
                    "name": name_display,
                    "nameEn": name_en,
                    "continent": cont_id,
                },
                "geometry": geom_dict,
            }
        )
        ne_meta[iso] = {
            "name": name_display,
            "nameEn": name_en,
            "continent": cont_id,
        }

    geojson = {"type": "FeatureCollection", "features": features}
    OUT_GEO.write_text(json.dumps(geojson, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return ne_meta, geojson


def build_co2_json(ne_meta: dict[str, dict]) -> dict:
    df = pd.read_csv(OWID_PATH, low_memory=False)
    df = df[(df["year"] >= YEAR_MIN) & (df["year"] <= YEAR_MAX)].copy()

    # Map Kosovo row (iso_code is NaN in OWID CSV)
    kos_mask = df["country"] == "Kosovo"
    df.loc[kos_mask, "iso_code"] = "KOS"

    # Build entity catalog
    entities: dict[str, dict] = {}
    countries_df = df[df["iso_code"].notna()].copy()

    # Sort deterministically by code
    for iso, grp in countries_df.groupby("iso_code"):
        iso = str(iso).strip()
        if iso in ("OWID_WRL",):
            continue
        grp = grp.sort_values("year")
        # Require at least one valid co2 or total_ghg measurement
        if grp["co2"].notna().sum() == 0 and grp["total_ghg"].notna().sum() == 0:
            continue

        meta = ne_meta.get(iso, {})
        country_en = str(grp["country"].iloc[-1])
        name_id = EXTRA_NAME_ID.get(iso) or meta.get("name") or country_en
        continent = meta.get("continent") or EXTRA_CONTINENT_ID.get(iso, "Lainnya")

        rows = []
        for _, r in grp.iterrows():
            gdp_bil = clean_num(r["gdp"] / 1e9, 2) if pd.notna(r["gdp"]) else None
            rows.append(
                [
                    int(r["year"]),
                    clean_num(r["co2"], 2),
                    clean_num(r["co2_per_capita"], 3),
                    clean_num(r["cumulative_co2"], 1),
                    clean_num(r["share_global_co2"], 3),
                    clean_num(r["co2_growth_prct"], 2),
                    clean_num(r["coal_co2"], 2),
                    clean_num(r["oil_co2"], 2),
                    clean_num(r["gas_co2"], 2),
                    clean_num(r["cement_co2"], 2),
                    clean_num(r["flaring_co2"], 2),
                    clean_num(r["other_industry_co2"], 2),
                    clean_num(r["population"], 0),
                    clean_num(r["total_ghg"], 2),
                    gdp_bil,
                ]
            )

        entities[iso] = {
            "code": iso,
            "name": name_id,
            "nameEn": country_en,
            "type": "country",
            "continent": continent,
            "mapped": iso in ne_meta,
            "rows": rows,
        }

    # Add special aggregates (World, continents, EU-27, income groups)
    for owid_name, info in SPECIAL_ENTITIES.items():
        grp = df[df["country"] == owid_name].sort_values("year")
        if grp.empty:
            continue
        rows = []
        for _, r in grp.iterrows():
            gdp_bil = clean_num(r["gdp"] / 1e9, 2) if pd.notna(r["gdp"]) else None
            rows.append(
                [
                    int(r["year"]),
                    clean_num(r["co2"], 2),
                    clean_num(r["co2_per_capita"], 3),
                    clean_num(r["cumulative_co2"], 1),
                    clean_num(r["share_global_co2"], 3),
                    clean_num(r["co2_growth_prct"], 2),
                    clean_num(r["coal_co2"], 2),
                    clean_num(r["oil_co2"], 2),
                    clean_num(r["gas_co2"], 2),
                    clean_num(r["cement_co2"], 2),
                    clean_num(r["flaring_co2"], 2),
                    clean_num(r["other_industry_co2"], 2),
                    clean_num(r["population"], 0),
                    clean_num(r["total_ghg"], 2),
                    gdp_bil,
                ]
            )
        entities[info["code"]] = {
            "code": info["code"],
            "name": info["name"],
            "nameEn": owid_name,
            "type": info["type"],
            "continent": info["name"] if info["type"] == "continent" else None,
            "mapped": False,
            "rows": rows,
        }

    # Compute exact latest available years for key metrics
    wrl_rows = df[(df["country"] == "World")]
    latest_co2_year = int(wrl_rows[wrl_rows["co2"].notna()]["year"].max())
    latest_ghg_year = int(wrl_rows[wrl_rows["total_ghg"].notna()]["year"].max())
    latest_gdp_year = int(wrl_rows[wrl_rows["gdp"].notna()]["year"].max())

    # Double-check ASEAN coverage
    asean_codes = ["IDN", "MYS", "THA", "VNM", "PHL", "SGP", "MMR", "KHM", "LAO", "BRN", "TLS"]
    present_asean = [c for c in asean_codes if c in entities]

    payload = {
        "meta": {
            "title": "Dashboard Emisi CO₂ & Gas Rumah Kaca Global",
            "yearMin": YEAR_MIN,
            "yearMax": latest_co2_year,
            "latestGhgYear": latest_ghg_year,
            "latestGdpYear": latest_gdp_year,
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "fields": FIELDS,
            "sources": [
                {
                    "name": "Our World in Data — CO2 and Greenhouse Gas Emissions",
                    "url": "https://owid-public.owid.io/data/co2/owid-co2-data.csv",
                    "docs": "https://github.com/owid/co2-data",
                },
                {
                    "name": "Natural Earth Data — 1:110m Admin 0 – Countries",
                    "url": "https://naciscdn.org/naturalearth/110m/cultural/ne_110m_admin_0_countries.zip",
                    "docs": "https://www.naturalearthdata.com/downloads/110m-cultural-vectors/",
                },
            ],
            "asean": present_asean,
            "continents": [
                "OWID_ASI",
                "OWID_NAM",
                "OWID_EUR",
                "OWID_AFR",
                "OWID_SAM",
                "OWID_OCE",
            ],
            "incomeGroups": [
                "OWID_HIC",
                "OWID_UMC",
                "OWID_LMC",
                "OWID_LIC",
            ],
        },
        "entities": entities,
    }

    OUT_DATA.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return payload


def main() -> None:
    OUT_GEO.parent.mkdir(parents=True, exist_ok=True)
    ne_meta, geo = build_geojson()
    payload = build_co2_json(ne_meta)

    matched = sum(1 for f in geo["features"] if f["id"] in payload["entities"])
    unmatched = [
        f["properties"]["nameEn"]
        for f in geo["features"]
        if f["id"] not in payload["entities"]
    ]
    print(f"GeoJSON features: {len(geo['features'])} ({OUT_GEO.stat().st_size:,} bytes)")
    print(f"Matched polygons to OWID: {matched} / {len(geo['features'])}")
    print(f"Unmatched polygons: {unmatched}")
    print(f"CO2 JSON entities: {len(payload['entities'])} ({OUT_DATA.stat().st_size:,} bytes)")
    print(
        f"Latest years -> CO2: {payload['meta']['yearMax']}, "
        f"GHG: {payload['meta']['latestGhgYear']}, "
        f"GDP: {payload['meta']['latestGdpYear']}"
    )
    # Sanity check Indonesia & World 2025
    for code in ("OWID_WRL", "IDN", "CHN", "USA", "IND"):
        ent = payload["entities"][code]
        last = ent["rows"][-1]
        print(f"  {code} ({ent['name']}): year={last[0]}, co2={last[1]} Mt, pc={last[2]} t, sh={last[4]}%, gr={last[5]}%")


if __name__ == "__main__":
    main()
