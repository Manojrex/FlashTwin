"""Metropolitan data endpoints. Keep static assets and optional area downloads separate."""

from .metro_data import ROOT, decode, m, json
from .model import Scenario, run
from fastapi import HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal
from functools import lru_cache
from threading import BoundedSemaphore

slots = BoundedSemaphore(3)
import numpy as np
import httpx, sqlite3, time
from starlette.responses import Response
import gzip


class Window(BaseModel):
    lon: float = Field(allow_inf_nan=False)
    lat: float = Field(allow_inf_nan=False)
    width: Literal[1000, 4000, 16000, 64000]
    scenario: Scenario


def install_metro(app, db):
    if not (ROOT / "config.json").exists():
        return
    cfg = json.loads((ROOT / "config.json").read_text())
    w, s, e, n = cfg["bounds"]
    grid = np.memmap(ROOT / "height.bin", dtype="<i2", mode="r", shape=(2048, 2048))
    app.mount("/atlas", StaticFiles(directory=ROOT))
    with sqlite3.connect(db) as con:
        con.execute(
            "CREATE TABLE IF NOT EXISTS atlas_cache(x INTEGER,y INTEGER,stamp REAL,payload BLOB,PRIMARY KEY(x,y))"
        )

    @app.get("/metro/catalog")
    def catalog():
        with sqlite3.connect(db) as con:
            return dict(
                bundled=[f.stem for f in ROOT.glob("*.pbf")],
                possible=len(list(m.tiles(w, s, e, n, 14))),
                cached=con.execute(
                    "SELECT x,y,stamp,length(payload) FROM atlas_cache"
                ).fetchall(),
            )

    @lru_cache(5)
    def parsed(raw, x, y):
        return gzip.compress(
            json.dumps(
                decode(raw, x, y, 14, cfg["bounds"]), separators=(",", ":")
            ).encode(),
            compresslevel=2,
        )

    @app.get("/metro/detail")
    def detail(lon: float, lat: float, online: bool = False):
        if not w <= lon <= e or not s <= lat <= n:
            raise HTTPException(422, "Outside the study area")
        x, y, z = m.tile(lon, lat, 14)
        file = ROOT / f"{x}-{y}.pbf"
        with sqlite3.connect(db) as con:
            row = con.execute(
                "SELECT payload FROM atlas_cache WHERE x=? AND y=?", (x, y)
            ).fetchone()
        raw = file.read_bytes() if file.exists() else row[0] if row else None
        if not raw and not online:
            raise HTTPException(
                404, "Detail not installed. Enable online detail to fetch this tile."
            )
        fresh = not raw
        if fresh:
            try:
                with slots:
                    r = httpx.get(
                        f"https://tiles.openfreemap.org/planet/20261227_080001_pt/14/{x}/{y}.pbf",
                        timeout=22,
                        headers={
                            "User-Agent": "FlashTwin-Bengaluru/2.0 (local GIS; github.com/Manojrex/FlashTwin)"
                        },
                    )
                r.raise_for_status()
                raw = r.content
            except httpx.HTTPStatusError as ex:
                raise HTTPException(
                    502,
                    f"OpenFreeMap HTTP {ex.response.status_code}. Check snapshot availability.",
                )
            except httpx.HTTPError:
                raise HTTPException(
                    502, "OpenFreeMap connection failed. Retry when online."
                )
        try:
            body = parsed(raw, x, y)
        except Exception:
            raise HTTPException(422, "Invalid vector tile. Not cached.")
        if fresh:
            with sqlite3.connect(db) as con:
                con.execute(
                    "INSERT OR REPLACE INTO atlas_cache VALUES(?,?,?,?)",
                    (x, y, time.time(), raw),
                )
        return Response(
            body,
            media_type="application/json",
            headers={"Content-Encoding": "gzip", "X-Tile": f"{x}-{y}"},
        )

    @app.get("/metro/neighbours")
    def neighbours(lon: float, lat: float):
        if not w <= lon <= e or not s <= lat <= n:
            raise HTTPException(422, "Outside study area")
        x, y, _ = m.tile(lon, lat, 14)
        points = []
        for i in range(x - 1, x + 2):
            for j in range(y - 1, y + 2):
                left, bottom, right, top = m.bounds(i, j, 14)
                if left < e and right > w and bottom < n and top > s:
                    points.append(
                        [
                            (max(w, left) + min(e, right)) / 2,
                            (max(s, bottom) + min(n, top)) / 2,
                        ]
                    )
        return points

    @app.post("/metro/clear")
    def clear():
        with sqlite3.connect(db) as con:
            con.execute("DELETE FROM atlas_cache")
        parsed.cache_clear()
        return {"ok": True}

    @app.post("/metro/storm")
    def storm(a: Window):
        L = a.width
        size = L // 1000 * 32
        i = round((a.lon - w) / (e - w) * 2048 - size / 2)
        j = round((n - a.lat) / (n - s) * 2048 - size / 2)
        if size == 2048:
            i = j = 0
        if min(i, j) < 0 or max(i, j) + size > 2048:
            raise HTTPException(422, "Select a location farther from the study edge.")
        z = (
            grid[j : j + size, i : i + size]
            .reshape(32, size // 32, 32, size // 32)
            .mean((1, 3))
        )
        bounds = [
            w + i * (e - w) / 2048,
            n - (j + size) * (n - s) / 2048,
            w + (i + size) * (e - w) / 2048,
            n - j * (n - s) / 2048,
        ]
        result = run(
            dict(
                width=L,
                z=z.tolist(),
                objects=[],
                terrain={"bounds": bounds, "source": "GLO-30 • resampled"},
            ),
            a.scenario,
        )
        result.pop("counts")
        result.pop("impacts")
        return result
