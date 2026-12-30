"""Wrap an embedded, metric GLB in 3D Tiles without changing its materials or mesh."""

import argparse, json, math, shutil, tempfile
from pathlib import Path
import numpy as np
from pyproj import Transformer
import trimesh


def convert(model, output, lon, lat, height, heading, kind, credit):
    if output.exists():
        raise ValueError(
            "Move the existing scene folder first. Refusing to overwrite it."
        )
    if not credit.strip() or len(credit) > 160:
        raise ValueError("Supply a credit of 1–160 characters")
    if kind not in ("model", "photogrammetry"):
        raise ValueError("Invalid source kind")
    if not (
        abs(lon - 77.6758) < 0.1
        and abs(lat - 12.928) < 0.1
        and 0 < height < 2000
        and math.isfinite(heading)
    ):
        raise ValueError(
            "Use a surveyed WGS84 anchor near Bellandur with ellipsoidal height in metres"
        )
    if model.stat().st_size > 128 * 1024**2:
        raise ValueError("Tile larger models externally before import")
    with model.open("rb") as f:
        if f.read(8) != b"glTF\x02\0\0\0":
            raise ValueError("Expected GLB 2.0")
        f.seek(12)
        size = int.from_bytes(f.read(4), "little")
        if f.read(4) != b"JSON" or size > 16000000:
            raise ValueError("Invalid metadata chunk")
        meta = json.loads(f.read(size))
    for item in meta.get("buffers", []) + meta.get("images", []):
        if "uri" in item and not item["uri"].startswith("data:"):
            raise ValueError("Embed textures and geometry in the GLB")
    scene = trimesh.load(model, force="scene", process=False)
    if not scene.geometry:
        raise ValueError("No geometry")
    lo, hi = scene.bounds
    center = (lo + hi) / 2
    radius = float(np.linalg.norm(hi - lo) / 2)
    if not 0 < radius <= 10000:
        raise ValueError("Check units and model bounds")
    x, y, z = Transformer.from_crs(4979, 4978, always_xy=True).transform(
        lon, lat, height
    )
    a, b, t = np.radians([lon, lat, heading])
    e = np.array([-np.sin(a), np.cos(a), 0])
    u = np.array([np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b)])
    n = np.cross(u, e)
    M = np.eye(4)
    M[:3, :3] = np.column_stack(
        [e * np.cos(t) - n * np.sin(t), n * np.cos(t) + e * np.sin(t), u]
    )
    M[:3, 3] = [x, y, z]
    data = dict(
        asset=dict(version="1.1"),
        geometricError=radius,
        root=dict(
            transform=M.T.flatten().tolist(),
            boundingVolume=dict(sphere=[center[0], -center[2], center[1], radius]),
            geometricError=0,
            refine="REPLACE",
            content=dict(uri="survey.glb"),
        ),
    )
    with tempfile.TemporaryDirectory(dir=output.parent) as td:
        dest = Path(td) / "scene"
        dest.mkdir()
        shutil.copyfile(model, dest / "survey.glb")
        (dest / "tileset.json").write_text(json.dumps(data))
        (dest / "source.json").write_text(
            json.dumps(
                dict(
                    kind=kind,
                    credit=credit,
                    lon=lon,
                    lat=lat,
                    height=height,
                    heading=heading,
                )
            )
        )
        dest.rename(output)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("model", type=Path)
    for k in ("lon", "lat", "height"):
        p.add_argument("--" + k, type=float, required=True)
    p.add_argument(
        "--heading",
        type=float,
        default=0,
        help="Clockwise degrees from north to local -Z",
    )
    p.add_argument("--kind", choices=["model", "photogrammetry"], required=True)
    p.add_argument("--credit", required=True)
    convert(output=Path("scene"), **vars(p.parse_args()))
