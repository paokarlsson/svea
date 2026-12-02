"""Bygger kartdata (SVG-banor) för övningskartan av råfilerna i data/.

    python3 tools/build_map.py      # skriver mapdata.js

Kräver shapely >= 2.1 och pyproj.  Koordinater projiceras till SWEREF 99 TM
(EPSG:3006, samma projektion som Lantmäteriets kartor) och skalas så att
1 enhet i SVG:n = 1 km.
"""
import json
import math
import pathlib

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import (LineString, MultiLineString, MultiPolygon, Point,
                              Polygon, box, shape)
from shapely.ops import linemerge, polylabel, unary_union

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = ROOT / "mapdata.js"

# Kartutsnitt i SWEREF 99 TM (meter)
X0, X1 = 215_000, 975_000
Y0, Y1 = 6_085_000, 7_700_000

_T = Transformer.from_crs(4326, 3006, always_xy=True)


def proj(geom):
    return shapely.transform(geom, lambda c: np.column_stack(_T.transform(c[:, 0], c[:, 1])))


def to_svg_xy(x, y):
    return (x - X0) / 1000.0, (Y1 - y) / 1000.0


def _num(tenths):
    s = f"{tenths / 10:g}"
    return s.replace("0.", ".", 1) if s.startswith("0.") else s.replace("-0.", "-.", 1)


def ring_path(coords, closed=True):
    """SVG-bana med en decimal; första punkten absolut, resten relativt (l)."""
    pts = []
    for x, y in coords:
        sx, sy = to_svg_xy(x, y)
        p = (round(sx * 10), round(sy * 10))
        if not pts or p != pts[-1]:
            pts.append(p)
    if closed and len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if len(pts) < 2:
        return ""
    out = [f"M{_num(pts[0][0])} {_num(pts[0][1])}l"]
    deltas = []
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        for v in (bx - ax, by - ay):
            t = _num(v)
            deltas.append(t if (t.startswith("-") or not deltas) else " " + t)
    out.append("".join(deltas))
    if closed:
        out.append("z")
    return "".join(out)


def poly_path(geom):
    polys = [geom] if isinstance(geom, Polygon) else list(getattr(geom, "geoms", []))
    parts = []
    for p in polys:
        if not isinstance(p, Polygon) or p.is_empty:
            continue
        parts.append(ring_path(p.exterior.coords))
        parts.extend(ring_path(r.coords) for r in p.interiors)
    return "".join(parts)


def line_path(geom):
    lines = [geom] if isinstance(geom, LineString) else list(geom.geoms)
    return "".join(ring_path(l.coords, closed=False) for l in lines if not l.is_empty)


def polygons(geom):
    if isinstance(geom, Polygon):
        return [geom]
    return [g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon)]


def drop_small(geom, min_area):
    keep = [p for p in polygons(geom) if p.area >= min_area]
    return MultiPolygon(keep) if len(keep) != 1 else keep[0]


def label_point(geom):
    biggest = max(polygons(geom), key=lambda p: p.area)
    pt = polylabel(biggest, tolerance=500)
    return [round(v, 1) for v in to_svg_xy(pt.x, pt.y)]


# ---------------------------------------------------------------- indata
osm = {k: proj(shape(v)).buffer(0) if "Polygon" in v["type"] else proj(shape(v))
       for k, v in json.loads((DATA / "osm_geoms.json").read_text()).items()}
ne = {f["properties"]["name"]: proj(shape(f["geometry"])).buffer(0)
      for f in json.loads((DATA / "ne_countries.json").read_text())["features"]}

view = box(X0, Y0, X1, Y1)
sweden = ne["Sweden"]

# ---------------------------------------------------------------- landskap
LANDSKAP = [
    # namn, landsdel
    ("Skåne", "G"), ("Blekinge", "G"), ("Halland", "G"), ("Småland", "G"),
    ("Öland", "G"), ("Gotland", "G"), ("Västergötland", "G"), ("Östergötland", "G"),
    ("Bohuslän", "G"), ("Dalsland", "G"),
    ("Värmland", "S"), ("Närke", "S"), ("Västmanland", "S"), ("Södermanland", "S"),
    ("Uppland", "S"), ("Dalarna", "S"),
    ("Gästrikland", "N"), ("Hälsingland", "N"), ("Härjedalen", "N"), ("Medelpad", "N"),
    ("Jämtland", "N"), ("Ångermanland", "N"), ("Västerbotten", "N"), ("Norrbotten", "N"),
    ("Lappland", "N"),
]
HISTORIC = ["Småland", "Västergötland", "Östergötland", "Bohuslän", "Dalsland", "Närke",
            "Västmanland", "Södermanland", "Uppland", "Gästrikland", "Hälsingland",
            "Medelpad", "Ångermanland", "Västerbotten", "Norrbotten"]
raw = {n: osm[n] for n in HISTORIC}
raw["Skåne"] = osm["L:Skåne"]
raw["Blekinge"] = osm["L:Blekinge"]
raw["Halland"] = osm["L:Halland"]
raw["Värmland"] = osm["L:Värmland"]
raw["Dalarna"] = osm["L:Dalarna"]
raw["Gotland"] = osm["K:Gotland"]
raw["Öland"] = osm["I:Öland"]
raw["Härjedalen"] = osm["K:Härjedalen"]
raw["Jämtland"] = osm["L:Jämtland"].difference(osm["K:Härjedalen"])
raw["Lappland"] = unary_union([osm["L:Norrbotten"], osm["L:Västerbotten"]])

# Ordning = prioritet vid överlapp: riktiga landskapsgränser först.
order = HISTORIC + ["Öland", "Gotland", "Skåne", "Blekinge", "Halland", "Värmland",
                    "Dalarna", "Härjedalen", "Jämtland", "Lappland"]
final, placed = {}, None
for n in order:
    g = raw[n] if placed is None else raw[n].difference(placed)
    g = g.intersection(sweden).buffer(0)
    final[n] = g
    placed = g if placed is None else unary_union([placed, g])

# Luckor (där NE:s kustlinje sticker ut utanför OSM-gränserna) ges till det
# landskap som delar längst gräns med luckan, annars till närmaste.
gaps = sweden.difference(placed).buffer(0)
for gap in polygons(gaps):
    if gap.area < 1e4:
        continue
    edge = gap.boundary.buffer(50)
    best = max(final, key=lambda n: final[n].intersection(edge).area)
    if final[best].intersection(edge).area == 0:
        best = min(final, key=lambda n: final[n].distance(gap))
    final[best] = unary_union([final[best], gap]).buffer(0)

for n in final:
    final[n] = drop_small(final[n].buffer(30).buffer(-30), 4e6)

names = [n for n, _ in LANDSKAP]
simpl = shapely.coverage_simplify([final[n] for n in names], 900)
final = dict(zip(names, simpl))

# Etikettpositioner som polylabel inte klarar snyggt (lon, lat).
LABEL_FIX = {
    "Bohuslän": (11.72, 58.55), "Blekinge": (15.3, 56.25), "Gästrikland": (16.72, 60.6),
    "Öland": (17.45, 56.72), "Gotland": (18.48, 57.5), "Halland": (12.82, 56.82),
    "Medelpad": (16.45, 62.68), "Uppland": (17.95, 60.05), "Södermanland": (16.8, 59.08),
    "Västerbotten": (19.95, 64.45), "Norrbotten": (22.6, 66.2), "Ångermanland": (17.75, 63.5),
    "Dalsland": (12.3, 58.98), "Närke": (15.0, 59.25), "Västmanland": (15.95, 59.78),
    "Dalarna": (13.85, 60.8), "Jämtland": (14.35, 64.05), "Lappland": (17.4, 66.75),
    "Härjedalen": (13.3, 62.3), "Hälsingland": (16.15, 61.55), "Värmland": (12.95, 59.85),
    "Skåne": (13.55, 55.9), "Småland": (14.8, 57.15),
}
# Landskap som bara har plats för etiketten utanför sin yta.
LABEL_OUTSIDE = {"Öland"}


def lonlat_svg(lon, lat):
    x, y = _T.transform(lon, lat)
    return [round(v, 1) for v in to_svg_xy(x, y)]


# Grannar och färger (fyrfärgning så att grannar aldrig får samma färg)
adj = {n: set() for n in names}
for i, a in enumerate(names):
    for b in names[i + 1:]:
        if final[a].buffer(300).intersection(final[b].buffer(300)).area > 2e6:
            adj[a].add(b)
            adj[b].add(a)
color = {}
for n in sorted(names, key=lambda n: -len(adj[n])):
    used = {color[m] for m in adj[n] if m in color}
    color[n] = next(c for c in range(5) if c not in used)

# Bokstäver A–Y för övningsbladet, ordnade norr till söder.
landskap = []
for n, part in LANDSKAP:
    g = final[n]
    lp = lonlat_svg(*LABEL_FIX[n]) if n in LABEL_FIX else label_point(g)
    landskap.append({"id": n, "name": n, "part": part, "d": poly_path(g), "label": lp,
                     "center": label_point(g), "color": color[n],
                     "outside": n in LABEL_OUTSIDE,
                     "neighbors": sorted(adj[n], key=names.index)})
for i, l in enumerate(sorted(landskap, key=lambda l: (round(l["center"][1] / 40), l["center"][0]))):
    l["letter"] = "ABCDEFGHIJKLMNOPQRSTUVWXY"[i]

landsdelar = []
for part in "GSN":
    u = unary_union([final[n] for n, p in LANDSKAP if p == part]).buffer(200).buffer(-200)
    u = MultiPolygon([Polygon(p.exterior) for p in polygons(u) if p.area > 2e7])
    landsdelar.append({"id": part, "d": poly_path(u)})


def through(geom, min_len):
    """Landskap som geometrin går genom/ligger i, störst andel först."""
    hits = []
    for n in names:
        inter = geom.intersection(final[n])
        size = inter.length if "Line" in geom.geom_type else inter.area
        if size >= min_len:
            hits.append((size, n))
    return [n for _, n in sorted(hits, reverse=True)]


# ---------------------------------------------------------------- sjöar
LAKES = ["Torneträsk", "Stora Lulevatten", "Hornavan", "Storsjön", "Siljan",
         "Mälaren", "Hjälmaren", "Vänern", "Vättern"]
# Var numret ska stå (lon, lat). Små sjöar får numret bredvid sig med en linje.
LAKE_BADGE = {
    "Torneträsk": (19.2, 68.13), "Stora Lulevatten": (18.95, 67.0), "Hornavan": (17.1, 66.0),
    "Storsjön": (13.95, 62.95), "Siljan": (15.45, 60.75), "Mälaren": (17.5, 59.66),
    "Hjälmaren": (15.85, 58.97), "Vänern": (13.45, 58.95), "Vättern": (14.55, 58.3),
}
lakes = []
lake_geoms = {}
for i, n in enumerate(LAKES, 1):
    g = osm[n]
    g = MultiPolygon([Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > 6e6])
                      for p in polygons(g)])
    g = drop_small(g, 1e6).simplify(250, preserve_topology=True)
    lake_geoms[n] = g
    lakes.append({"id": n, "name": n, "num": i, "d": poly_path(g), "anchor": label_point(g),
                  "badge": lonlat_svg(*LAKE_BADGE[n]), "in": through(g, 5e6)})

# ---------------------------------------------------------------- älvar
RIVERS = ["Torne älv", "Kalix älv", "Lule älv", "Pite älv", "Skellefte älv",
          "Vindelälven", "Ume älv", "Ångermanälven", "Indalsälven", "Ljungan",
          "Ljusnan", "Dalälven", "Klarälven", "Göta älv"]
# Ungefärlig plats för numret (lon, lat); snäpps till närmaste punkt på älven.
RIVER_BADGE = {
    "Torne älv": (21.9, 67.6), "Kalix älv": (22.3, 66.85), "Lule älv": (20.4, 66.55),
    "Pite älv": (19.45, 65.87), "Skellefte älv": (19.1, 65.2), "Vindelälven": (17.7, 65.45),
    "Ume älv": (18.7, 64.6), "Ångermanälven": (17.1, 63.75), "Indalsälven": (16.3, 63.08),
    "Ljungan": (15.2, 62.55), "Ljusnan": (14.6, 62.05), "Dalälven": (16.2, 60.2),
    "Klarälven": (13.15, 60.4), "Göta älv": (12.15, 58.08),
}
# Var älven mynnar (visas i plugga-läget).
RIVER_MOUTH = {
    "Torne älv": "Bottenviken vid Haparanda", "Kalix älv": "Bottenviken vid Kalix",
    "Lule älv": "Bottenviken vid Luleå", "Pite älv": "Bottenviken vid Piteå",
    "Skellefte älv": "Bottenviken vid Skellefteå", "Vindelälven": "Ume älv vid Vännäs",
    "Ume älv": "Bottenviken vid Umeå", "Ångermanälven": "Bottenhavet vid Kramfors",
    "Indalsälven": "Bottenhavet vid Timrå", "Ljungan": "Bottenhavet söder om Sundsvall",
    "Ljusnan": "Bottenhavet vid Ljusne", "Dalälven": "Bottenhavet vid Skutskär",
    "Klarälven": "Vänern vid Karlstad", "Göta älv": "Kattegatt vid Göteborg",
}
land_buf = sweden.buffer(6000)


def clean_river(geom):
    if isinstance(geom, LineString):
        geom = MultiLineString([geom])
    merged = linemerge(geom)
    parts = [merged] if isinstance(merged, LineString) else list(merged.geoms)
    parts = [p for p in parts if p.length > 6000]
    # Laga små glapp (t.ex. där älven går genom en sjö som inte är med i relationen)
    changed = True
    while changed and len(parts) > 1:
        changed = False
        best = None
        for i in range(len(parts)):
            for j in range(i + 1, len(parts)):
                for a in (0, -1):
                    for b in (0, -1):
                        pa, pb = parts[i].coords[a], parts[j].coords[b]
                        d = math.dist(pa, pb)
                        if d < 25000 and (best is None or d < best[0]):
                            best = (d, i, j, a, b)
        if best:
            _, i, j, a, b = best
            ci, cj = list(parts[i].coords), list(parts[j].coords)
            if a == 0:
                ci.reverse()
            if b == -1:
                cj.reverse()
            parts[i] = LineString(ci + cj)
            parts.pop(j)
            changed = True
    g = MultiLineString(parts).intersection(land_buf)
    return g.simplify(350, preserve_topology=False)


rivers = []
for i, n in enumerate(RIVERS, 1):
    g = osm[n]
    if n == "Dalälven":
        g = unary_union([osm["Dalälven"], osm["Österdalälven"], osm["Västerdalälven"]])
    g = clean_river(g)
    bx, by = _T.transform(*RIVER_BADGE[n])
    lines = [g] if isinstance(g, LineString) else list(g.geoms)
    snap = min((l.interpolate(l.project(Point(bx, by))) for l in lines),
               key=lambda p: p.distance(Point(bx, by)))
    rivers.append({"id": n, "name": n, "num": i, "d": line_path(g),
                   "anchor": [round(v, 1) for v in to_svg_xy(snap.x, snap.y)],
                   "through": through(g, 15000), "mouth": RIVER_MOUTH[n]})

# ---------------------------------------------------------------- grannländer
neighbors = []
for n, g in ne.items():
    if n == "Sweden":
        continue
    c = g.intersection(view.buffer(50_000))
    if c.is_empty:
        continue
    c = drop_small(c.simplify(1500), 2e7)
    neighbors.append({"id": n, "d": poly_path(c)})

NEIGHBOR_LABELS = [
    {"text": "NORGE", "at": lonlat_svg(10.6, 63.9)},
    {"text": "FINLAND", "at": lonlat_svg(26.0, 65.3)},
    {"text": "DANMARK", "at": lonlat_svg(9.6, 56.15)},
    {"text": "Bottenviken", "at": lonlat_svg(23.2, 65.15), "sea": True},
    {"text": "Bottenhavet", "at": lonlat_svg(19.8, 61.7), "sea": True},
    {"text": "Östersjön", "at": lonlat_svg(19.6, 56.3), "sea": True},
    {"text": "Kattegatt", "at": lonlat_svg(11.45, 56.85), "sea": True},
    {"text": "Skagerrak", "at": lonlat_svg(9.9, 58.0), "sea": True},
]

data = {
    "view": [0, 0, round((X1 - X0) / 1000), round((Y1 - Y0) / 1000)],
    "sweden": poly_path(drop_small(sweden.simplify(900), 4e6)),
    "neighbors": neighbors,
    "neighborLabels": NEIGHBOR_LABELS,
    "landskap": landskap,
    "landsdelar": landsdelar,
    "rivers": rivers,
    "lakes": lakes,
    "cities": [{"name": "Stockholm", "at": lonlat_svg(18.07, 59.33)}],
    "attribution": "Kartdata © OpenStreetMap-bidragsgivare (ODbL) och Natural Earth",
}
js = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
OUT.write_text("// Genererad av tools/build_map.py. " + data["attribution"] + "\nwindow.MAPDATA=" + js + ";\n")
print(f"skrev {OUT} ({OUT.stat().st_size // 1024} kB)")
for l in landskap:
    print(f"  {l['letter']} {l['name']:14s} färg {l['color']}  grannar: {', '.join(l['neighbors'])}")
for r in rivers:
    print(f"  {r['num']:2d} {r['name']:14s} genom: {', '.join(r['through'])}")
for r in lakes:
    print(f"  {r['num']:2d} {r['name']:16s} i: {', '.join(r['in'])}")
