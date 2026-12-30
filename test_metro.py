import os, tempfile

os.environ["FLASH_DB"] = tempfile.mktemp()
from backend.app import app
from fastapi.testclient import TestClient

c = TestClient(app)
a = c.get("/atlas/places.json").json()
for name in [
    "whitefield",
    "bellandur",
    "koramangala",
    "electronic city",
    "indiranagar",
    "devanahalli",
]:
    p = next(r for r in a if r[0].lower() in (name, name + "u") and r[1] != "Ward 2022")
    print(p[:4])
    q = c.get("/metro/detail", params={"lon": p[2], "lat": p[3]})
    print(q.status_code)
    assert q.status_code == 200 and any(u[0] == "building" for u in q.json()["paths"])
for width in [1000, 4000, 16000, 64000]:
    for grid in [16, 32]:
        r = c.post(
            "/metro/storm",
            json=dict(
                lon=77.62,
                lat=13.03,
                width=width,
                scenario=dict(grid=grid, rain=100, minutes=60, duration=60),
            ),
        ).json()
        assert (
            abs(r["balance"]["rain"] - width**2 * 0.1) < 0.001
            and abs(r["balance"]["residual"]) < 0.001
        )
        assert len(r["peak"]) == grid**2
        assert len(r["maxFaceSpeed"]) == grid**2 and max(r["maxFaceSpeed"]) > 0
        assert set(r["flowOffset"]) <= {0, 1, -1, grid, -grid}
print("Metro checks passed")
assert len(c.get("/metro/neighbours?lon=77.62&lat=13.03").json()) == 9
assert c.get("/metro/detail?lon=0&lat=0").status_code == 422
assert c.get("/metro/neighbours?lon=0&lat=0").status_code == 422
from pathlib import Path
import json, numpy as np
from backend.metro_data import decode

cfg = c.get("/atlas/config.json").json()
count = 0
for f in Path("metro").glob("*.pbf"):
    x, y = map(int, f.stem.split("-"))
    data = decode(f.read_bytes(), x, y, 14, cfg["bounds"])
    count += sum(row[0] == "building" for row in data["paths"])
print("Bundled footprint parts", count)
heights = np.fromfile("metro/height.bin", dtype="<i2").reshape(2048, 2048)
assert heights.min() > 600 and heights.max() < 1300


def verify(tile):
    assert (Path("metro") / tile["content"]["uri"]).read_bytes()[:4] == b"glTF"
    return 1 + sum(map(verify, tile.get("children", [])))


assert verify(json.load(open("metro/tileset.json"))["root"]) == 341
print("Assets passed")
