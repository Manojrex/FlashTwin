# Optional regeneration only. See SOURCES.md
import numpy as np, rasterio, mapbox_vector_tile, json, math
from shapely.geometry import shape, box
from shapely import get_parts
from collections import Counter

lon, lat = 77.6758, 12.928
cx = 16384 * (lon + 180) / 360
cy = 8192 * (1 - math.asinh(math.tan(math.radians(lat))) / math.pi)
scale = 40075016.7 * math.cos(math.radians(lat)) / 16384
a = []
for x in (11726, 11727):
    layers = mapbox_vector_tile.decode(
        open("/tmp/" + str(x), "rb").read(), default_options={"y_coord_down": True}
    )
    for k, t in [
        ("water", "water"),
        ("building", "building"),
        ("transportation", "road"),
        ("waterway", "channel"),
    ]:
        for f in layers[k]["features"]:
            p = f["properties"]
            for g in get_parts(shape(f["geometry"])):
                if (
                    t in ["road", "channel"] and g.geom_type != "LineString"
                ) or not g.is_valid:
                    continue
                for part in get_parts(g.intersection(box(0, 0, 4096, 4096))):
                    if part.geom_type not in ["LineString", "Polygon"]:
                        continue
                    pts = [
                        (
                            round((x + i / 4096 - cx) * scale, 2),
                            round((7598 + j / 4096 - cy) * scale, 2),
                        )
                        for i, j in (
                            part.exterior if part.geom_type == "Polygon" else part
                        ).coords
                    ]
                    from shapely.geometry import Polygon, LineString

                    geom = (Polygon if part.geom_type == "Polygon" else LineString)(pts)
                    for z in get_parts(geom.intersection(box(-500, -500, 500, 500))):
                        if z.geom_type != part.geom_type or z.length < 2:
                            continue
                        a.append(
                            dict(
                                kind=t,
                                pts=list(
                                    (
                                        z.exterior if t in ["building", "water"] else z
                                    ).coords
                                ),
                                h=p.get("render_height", 6),
                                props=p,
                                source=f.get("id"),
                            )
                        )


def dem(n):
    from rasterio.warp import reproject

    d = np.zeros((n, n))
    with rasterio.open("/tmp/dem") as src:
        reproject(
            rasterio.band(src, 1),
            d,
            dst_crs="EPSG:4326",
            dst_transform=rasterio.transform.from_bounds(
                lon - 500 / 108500,
                lat - 500 / 111320,
                lon + 500 / 108500,
                lat + 500 / 111320,
                n,
                n,
            ),
            resampling=rasterio.enums.Resampling.bilinear,
        )
    print(d.min(), d.max())
    return d.round(2).tolist()


print(Counter(o["kind"] for o in a))
json.dump(dict(objects=a, z=dem(32), lat=lat, lon=lon), open("backend/city.json", "w"))
