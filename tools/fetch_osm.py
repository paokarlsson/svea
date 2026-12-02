"""Hämtar kartgeometrier från OpenStreetMap (via Nominatim) och Natural Earth.

Körs en gång; resultatet sparas i data/ och checkas in, så att build_map.py
kan köras utan nätverk.

    python3 tools/fetch_osm.py

Nominatim tillåter max 1 anrop/sekund, så skriptet tar ett par minuter.
Data © OpenStreetMap-bidragsgivare (ODbL) och Natural Earth (public domain).
"""
import json
import pathlib
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
UA = {"User-Agent": "geo-study-map/1.0"}

# OSM-relationer. Landskap som saknar egen "historic"-gräns i OSM byggs i
# build_map.py av län (L:), kommuner (K:) eller öar (I:).
RELATIONS = {
    # landskap (boundary=historic)
    "Småland": 9691220, "Västergötland": 11881748, "Östergötland": 3711945,
    "Bohuslän": 8812092, "Dalsland": 13738911, "Närke": 4205693,
    "Västmanland": 11086931, "Södermanland": 3985130, "Uppland": 4108474,
    "Gästrikland": 296316, "Hälsingland": 296317, "Medelpad": 5825057,
    "Ångermanland": 5828439, "Västerbotten": 6202854, "Norrbotten": 6202721,
    # län, kommuner och öar
    "L:Skåne": 54409, "L:Blekinge": 54413, "L:Halland": 54403,
    "L:Värmland": 54223, "L:Dalarna": 52834, "L:Jämtland": 52826,
    "L:Norrbotten": 52824, "L:Västerbotten": 52825,
    "K:Härjedalen": 935534, "K:Gotland": 1125739, "I:Öland": 5176227,
    # älvar
    "Torne älv": 8544989, "Kalix älv": 8544996, "Lule älv": 6974663,
    "Pite älv": 11632162, "Skellefte älv": 13109726, "Vindelälven": 11632161,
    "Ume älv": 7427577, "Ångermanälven": 11632509, "Indalsälven": 11632532,
    "Ljungan": 13211676, "Ljusnan": 10739741, "Dalälven": 8521247,
    "Österdalälven": 8520812, "Västerdalälven": 8521073,
    "Klarälven": 8928113, "Göta älv": 8927408,
    # sjöar
    "Torneträsk": 60173, "Stora Lulevatten": 17153, "Hornavan": 66181,
    "Storsjön": 1298025, "Siljan": 5336, "Mälaren": 1433877,
    "Hjälmaren": 7021, "Vänern": 1239458, "Vättern": 253599,
}

NE_URL = ("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
          "master/geojson/ne_10m_admin_0_countries.geojson")
NE_KEEP = {"Sweden", "Norway", "Finland", "Denmark", "Aland", "Estonia",
           "Latvia", "Lithuania", "Russia", "Germany", "Poland"}


def nominatim(path, params):
    url = f"https://nominatim.openstreetmap.org/{path}?" + urllib.parse.urlencode(params)
    for attempt in range(6):
        time.sleep(2 + attempt * 10)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            print("  försöker igen efter", e.code)
    raise RuntimeError(url)


def fetch_osm():
    inv = {v: k for k, v in RELATIONS.items()}
    items = list(RELATIONS.values())
    out = {}
    for i in range(0, len(items), 10):
        fc = nominatim("lookup", {
            "osm_ids": ",".join(f"R{v}" for v in items[i:i + 10]),
            "format": "geojson", "polygon_geojson": 1, "polygon_threshold": 0.001,
        })
        for f in fc["features"]:
            name = inv[f["properties"]["osm_id"]]
            out[name] = f["geometry"]
            print(name, f["geometry"]["type"])
    missing = set(RELATIONS) - set(out)
    if missing:
        raise SystemExit(f"Saknas: {sorted(missing)}")
    (DATA / "osm_geoms.json").write_text(json.dumps(out, ensure_ascii=False))


def fetch_ne():
    import shapely
    from shapely.geometry import box, mapping, shape
    with urllib.request.urlopen(urllib.request.Request(NE_URL, headers=UA), timeout=300) as r:
        fc = json.load(r)
    nordic = box(2, 53, 34, 72)  # lon/lat-ruta runt Norden
    feats = []
    for f in fc["features"]:
        if f["properties"]["ADMIN"] not in NE_KEEP:
            continue
        g = shapely.set_precision(shape(f["geometry"]).intersection(nordic), 0.0001)
        if not g.is_empty:
            feats.append({"type": "Feature", "properties": {"name": f["properties"]["ADMIN"]},
                          "geometry": mapping(g)})
    (DATA / "ne_countries.json").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats},
                   ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    fetch_osm()
    fetch_ne()
