"""Build a georeferenced hierarchy of textured terrain tiles, not photogrammetry."""

from pathlib import Path
import argparse, json
import numpy as np
from PIL import Image
import rasterio as rio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from pyproj import Transformer
import trimesh

C = json.loads(Path("backend/city.json").read_text())
cx, cy = C["lon"], C["lat"]
xyz = Transformer.from_crs(4979, 4978, always_xy=True)
origin = np.array(xyz.transform(cx, cy, 850))
a, b = np.radians([cx, cy])
east = np.array([-np.sin(a), np.cos(a), 0])
up = np.array([np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b)])
rotation = np.column_stack([east, np.cross(up, east), up])
matrix = np.eye(4)
matrix[:3, :3] = rotation
matrix[:3, 3] = origin


def sample(src, bounds, n, channels):
    out = np.full((channels, n, n), np.nan, dtype="float32")
    for i in range(channels):
        reproject(
            rio.band(src, i + 1),
            out[i],
            dst_crs="EPSG:4326",
            dst_transform=from_bounds(*bounds, n, n),
            dst_nodata=np.nan,
            resampling=Resampling.bilinear,
        )
    if channels == 3 and not np.isnan(out).all(axis=0).any():
        out = np.nan_to_num(out)
    if not np.isfinite(out).all():
        raise ValueError((src.name, bounds, np.isnan(out).sum()))
    return out


def build(rgb, dem, folder, width, levels, size, metro=False):
    if metro:
        cx,cy=77.62,13.03
    else:
        cx,cy=C["lon"],C["lat"]
    folder.mkdir(exist_ok=True)
    if rgb.count < 3 or rgb.dtypes[0] != "uint8":
        raise ValueError("Expected 8-bit RGB")

    def piece(x, y, w, level, key):
        n = 33 if metro else 65
        l, r = cx + (x - w / 2) / 108500, cx + (x + w / 2) / 108500
        bottom, top = cy - (y + w / 2) / 111320, cy - (y - w / 2) / 111320
        dx = (r - l) / (n - 1) / 2
        dy = (top - bottom) / (n - 1) / 2
        h = sample(dem, (l - dx, bottom - dy, r + dx, top + dy), n, 1)[0]
        image = Image.fromarray(
            sample(rgb, (l, bottom, r, top), size, 3).transpose(1, 2, 0).astype("uint8")
        )
        if metro: image.format="JPEG"
        lon, lat = np.meshgrid(np.linspace(l, r, n), np.linspace(top, bottom, n))
        points = np.stack(xyz.transform(lon, lat, h.astype(float)), axis=-1).reshape(
            -1, 3
        )
        vertices = (points - origin) @ rotation
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(1, 0, n))
        uv = np.stack((u, v), axis=-1).reshape(-1, 2)
        i = np.arange(n * n).reshape(n, n)[:-1, :-1].flatten()
        faces = np.concatenate(
            [np.stack([i, i + n, i + 1], 1), np.stack([i + 1, i + n, i + n + 1], 1)]
        )
        # Short skirts hide cracks where neighbours have different mesh resolutions.
        grid = np.arange(n * n).reshape(n, n)
        for edge in (grid[0], grid[:, -1], grid[-1, ::-1], grid[::-1, 0]):
            j = np.arange(n - 1) + len(vertices)
            vertices = np.vstack((vertices, vertices[edge] - [0, 0, 12]))
            uv = np.vstack((uv, uv[edge]))
            faces = np.vstack(
                (
                    faces,
                    np.stack([edge[:-1], edge[1:], j], 1),
                    np.stack([j, edge[1:], j + 1], 1),
                )
            )
        mat = trimesh.visual.material.PBRMaterial(
            baseColorTexture=image,
            metallicFactor=0,
            roughnessFactor=1,
            doubleSided=True,
        )
        mesh = trimesh.Trimesh(
            vertices,
            faces,
            visual=trimesh.visual.TextureVisuals(uv=uv, material=mat),
            process=False,
        )
        mesh.apply_transform(
            trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0])
        )  # ENU z-up to glTF y-up
        mesh.export(folder / (key + ".glb"))
        center = vertices.mean(axis=0)
        radius = np.linalg.norm(vertices - center, axis=1).max() + 40
        node = dict(
            boundingVolume=dict(sphere=[*center, radius]),
            geometricError=w / 110 if level else 0,
            refine="REPLACE",
            content=dict(uri=key + ".glb"),
        )
        if level:
            node["children"] = [
                piece(x + i * w / 4, y + j * w / 4, w / 2, level - 1, key + str(k))
                for k, (i, j) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)])
            ]
        return node

    root = piece(0, 0, width, levels, "region")
    root["transform"] = matrix.T.flatten().tolist()
    (folder / "tileset.json").write_text(
        json.dumps(dict(asset=dict(version="1.1"), geometricError=width, root=root))
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("rgb")
    p.add_argument("dem")
    p.add_argument("folder", type=Path)
    p.add_argument("--width", type=float, default=8000)
    p.add_argument("--levels", type=int, choices=range(5), default=2)
    p.add_argument("--size", type=int, choices=[256, 512, 1024], default=256)
    a = p.parse_args()
    with rio.open(a.rgb) as rgb, rio.open(a.dem) as dem:
        build(rgb, dem, a.folder, a.width, a.levels, a.size)
