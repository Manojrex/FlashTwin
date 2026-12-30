"""Offline preprocessing. Run in a fresh checkout with the raw source directory."""

import sys
from pathlib import Path
import rasterio as rio, numpy as np
from rasterio.merge import merge
from rasterio.warp import transform_bounds
from rasterio.transform import from_bounds
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from PIL import Image
import json

root = Path(sys.argv[1])
dest = Path("metro")
dest.mkdir(exist_ok=True)
x, y, width = 77.62, 13.03, 64000
bounds = [
    x - width / 217000,
    y - width / 222640,
    x + width / 217000,
    y + width / 222640,
]
for name, files in [("height", ["12", "13"]), ("rgb", ["GQ", "HQ"])]:
    sources = [rio.open(root / (f + ".tif")) for f in files]
    b = transform_bounds("EPSG:4326", sources[0].crs, *bounds)
    data, tf = merge(
        sources,
        bounds=(
            b[0] - 200 * abs(sources[0].res[0]),
            b[1] - 200 * abs(sources[0].res[1]),
            b[2] + 200 * abs(sources[0].res[0]),
            b[3] + 200 * abs(sources[0].res[1]),
        ),
    )
    with rio.open(
        root / (name + ".tif"),
        "w",
        driver="GTiff",
        width=data.shape[2],
        height=data.shape[1],
        count=len(data),
        crs=sources[0].crs,
        transform=tf,
        dtype=data.dtype,
        tiled=True,
    ) as out:
        out.write(data)
    if name == "height":
        with rio.open(root / "height.tif") as d, WarpedVRT(
            d,
            crs="EPSG:4326",
            width=2048,
            height=2048,
            transform=from_bounds(*bounds, 2048, 2048),
            resampling=Resampling.bilinear,
        ) as src:
            a = src.read(1)
            print(a.min(), a.max())
            assert a.min() > 0
            a.round().astype("<i2").tofile(dest / "height.bin")
    else:
        print("black pixels", np.all(data == 0, axis=0).sum())
        Image.fromarray(data[:, ::12, ::12].transpose(1, 2, 0)).save("/tmp/look.jpg")
from build_region import build

with rio.open(root / "rgb.tif") as src, rio.open(root / "height.tif") as dem:
    build(src, dem, dest, width, 4, 400, True)
(dest / "config.json").write_text(
    json.dumps(dict(name="Bengaluru", bounds=bounds, width=width, center=[x, y]))
)
# A separate low-memory reflectance reference for reconstructed surfaces.
from build_region import sample

with rio.open(root / "rgb.tif") as src:
    rgb = sample(src, bounds, 3200, 3).transpose(1, 2, 0).astype("uint8")
    Image.fromarray(rgb).save(dest / "surface.jpg", quality=88)
