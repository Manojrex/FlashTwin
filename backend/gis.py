import json, math
from pathlib import Path
from shapely.geometry import shape, box, LineString, Polygon
import numpy as np

city = json.loads(Path(__file__).with_name("city.json").read_text())


def demo():
    a = []

    def add(kind, pts, h=0):
        a.append(dict(kind=kind, pts=pts, h=h, props={}, source="Simulated"))

    for i in range(-400, 401, 100):
        add("road", [[i, -500], [i, 500]])
        add("road", [[-500, i], [500, i]])
        for j in range(-400, 401, 100):
            add(
                "building",
                [
                    [i + 12, j + 14],
                    [i + 68, j + 14],
                    [i + 68, j + 70],
                    [i + 12, j + 70],
                    [i + 12, j + 14],
                ],
                10 + (i * j // 10000) % 8 * 5,
            )
    add("drain", [[-400, 0], [400, 0]])
    y, x = np.mgrid[-1:1:32j, -1:1:32j]
    return dict(
        objects=a, z=(5 * (x * x + y * y)).tolist(), lat=city["lat"], lon=city["lon"]
    )


def convert(fc):
    if (
        fc.get("type") != "FeatureCollection"
        or "crs" in fc
        or not 0 < len(fc["features"]) <= 2000
    ):
        raise ValueError
    data = []
    for f in fc["features"]:
        g = shape(f["geometry"])
        p = f["properties"]
        k = p["kind"]
        if (
            g.geom_type
            != dict(
                building="Polygon",
                water="Polygon",
                road="LineString",
                drain="LineString",
                channel="LineString",
            )[k]
            or g.is_empty
            or not g.is_valid
            or (g.geom_type == "Polygon" and len(g.interiors))
        ):
            raise ValueError
        pts = [
            [(x - city["lon"]) * 108500, (city["lat"] - y) * 111320]
            for x, y in (g.exterior if g.geom_type == "Polygon" else g).coords
        ]
        h = float(p.get("height", 6))
        if not 0 < h <= 500 or any(abs(i) > 500 for pt in pts for i in pt):
            raise ValueError
        data.append(dict(kind=k, pts=pts, h=h, props=p, source="Imported"))
    return data


def cells(o, n):
    g = (Polygon if o["kind"] in ["building", "water"] else LineString)(o["pts"])
    d = 1000 / n
    l, t, r, b = [min(n - 1, max(0, int((v + 500) / d))) for v in g.bounds]
    return [
        j * n + i
        for j in range(t, b + 1)
        for i in range(l, r + 1)
        if g.intersects(
            box(i * d - 500, j * d - 500, (i + 1) * d - 500, (j + 1) * d - 500)
        )
    ]
