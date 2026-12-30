from backend.metro_data import *
import sys
from shapely.ops import unary_union
from shapely import make_valid
from concurrent.futures import ThreadPoolExecutor
import subprocess

cfg = json.loads((ROOT / "config.json").read_text())
bounds = cfg["bounds"]
places = {}
paths = []
for t in m.tiles(*bounds, 12):
    a = decode((Path(sys.argv[1]) / f"12-{t.x}-{t.y}").read_bytes(), *t, bounds)
    for r in a["names"]:
        places.setdefault((r[0], r[1], round(r[2], 2), round(r[3], 2)), r)
    paths.extend(a["paths"])
wards = []
polys = []
for f in json.load(open(ROOT / "wards.json"))["features"]:
    p = make_valid(shape(f["geometry"]))
    polys.append(p)
    q = p.representative_point()
    name = f["properties"]["KGISWardName"]
    places[(name, "ward")] = [name, "Ward 2022", q.x, q.y, ""]
    for g in getattr(p, "geoms", [p]):
        if g.geom_type == "Polygon":
            wards.append(["ward", name, list(g.simplify(0.00018).exterior.coords)])
for g in getattr((u := unary_union(polys)), "geoms", [u]):
    if g.geom_type == "Polygon":
        wards.append(["bbmp", "BBMP 2022", list(g.simplify(0.00015).exterior.coords)])


def save(name, obj):
    (ROOT / name).write_text(json.dumps(obj, separators=(",", ":")))


save("places.json", list(places.values()))
save("lines.json", paths + wards)
print(len(places), len(paths), len(polys))
targets = set()
for name in [
    "whitefield",
    "koramangala",
    "electronic city",
    "electronics city",
    "indiranagar",
    "bellanduru",
    "kempegowda international airport",
    "hebbal",
    "yelahanka",
    "devanahalli",
    "marathahalli",
    "bengaluru",
    "jayanagar",
    "hsr layout",
    "kengeri",
    "malleshwaram",
    "peenya",
    "rajajinagar",
    "domlur",
    "bommanahalli",
    "krishnarajapura",
    "hennur",
    "thanisandra",
]:
    rows = [r for r in places.values() if r[0].lower() == name]
    print(name, rows[:1])
    if rows:
        targets.add(m.tile(*rows[0][2:4], 14))


def download(t):
    p = ROOT / f"{t.x}-{t.y}.pbf"
    if not p.exists():
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "-A",
                "FlashTwin-Bengaluru/2.0 (local GIS; github.com/Manojrex/FlashTwin)",
                "--retry",
                "2",
                "--compressed",
                f"https://tiles.openfreemap.org/planet/20261227_080001_pt/14/{t.x}/{t.y}.pbf",
                "-o",
                str(p),
            ],
            check=True,
        )


with ThreadPoolExecutor(4) as ex:
    list(ex.map(download, targets))
lookup = {}
for f in sorted(ROOT.glob("*.pbf")):
    x, y = map(int, f.stem.split("-"))
    for r in decode(f.read_bytes(), x, y, 14, bounds)["names"]:
        if not r[0].isdigit():
            lookup.setdefault((r[0], r[1], round(r[2], 3), round(r[3], 3)), r)
save("detailNames.json", list(lookup.values()))
print("Detailed labels", len(lookup))
