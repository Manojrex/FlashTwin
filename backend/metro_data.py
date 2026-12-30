"""OSM vector tile decoding. Store WGS84 coordinates and source properties."""

import math, json, gzip
from pathlib import Path
import mercantile as m, mapbox_vector_tile as vt
from shapely.geometry import shape, box
from shapely import get_coordinates

ROOT = Path("metro")


def decode(raw, x, y, z, bounds):
    t = m.Tile(x, y, z)
    mask = box(*bounds).intersection(box(*m.bounds(t)))
    data = vt.decode(gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw)
    names = []
    paths = []
    for k, l in data.items():
        if k not in (
            "place",
            "poi",
            "water",
            "water_name",
            "park",
            "transportation",
            "transportation_name",
            "aerodrome_label",
            "aeroway",
            "waterway",
            "building",
            "housenumber",
        ):
            continue
        size = l["extent"]

        def point(u, v):
            return [
                round((x + u / size) / 2**z * 360 - 180, 6),
                round(
                    math.degrees(
                        math.atan(
                            math.sinh(math.pi * (1 - 2 * (y + 1 - v / size) / 2**z))
                        )
                    ),
                    6,
                ),
            ]

        for f in l["features"]:
            p = f["properties"]
            cat = p.get("class", k)
            name = (
                p.get("name:en")
                or p.get("name_int")
                or p.get("name")
                or p.get("housenumber")
            )
            geom = shape(f["geometry"])
            if geom.is_empty:
                continue
            if name:
                q = geom.representative_point()
                a, b = point(q.x, q.y)
                if bounds[0] < a < bounds[2] and bounds[1] < b < bounds[3]:
                    names.append([str(name), cat, a, b, p.get("name:kn", "")])
            if k not in (
                "water",
                "waterway",
                "transportation",
                "aeroway",
                "building",
                "park",
            ):
                continue
            if (
                z == 12
                and k == "transportation"
                and cat
                not in ("rail", "transit", "motorway", "trunk", "primary", "secondary")
            ):
                continue
            for g in getattr(geom, "geoms", [geom]):
                if g.geom_type not in ("Polygon", "LineString"):
                    continue
                coords = [
                    point(a, b)
                    for a, b in (
                        g.exterior.coords if g.geom_type == "Polygon" else g.coords
                    )
                ]
                if k == "building":
                    if not mask.covers(
                        shape({"type": "Polygon", "coordinates": [coords]}).centroid
                    ):
                        continue
                    paths.append(
                        [k, cat, coords, p.get("render_height"), name, f.get("id")]
                    )
                else:
                    paths.append([k, cat, coords])
    return dict(names=names, paths=paths)
