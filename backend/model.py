import time, hashlib, json
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict
import numpy as np
from .gis import cells


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: str = Field(default="Heavy rain", min_length=1, max_length=64)
    rain: float = Field(70, ge=0, le=300)
    minutes: int = Field(60, ge=1, le=240)
    duration: int = Field(90, ge=1, le=360)
    infiltration: float = Field(10, ge=0, le=100)
    impervious: float = Field(70, ge=0, le=100)
    saturation: float = Field(30, ge=0, le=100)
    capacity: float = Field(12, ge=0, le=300)
    blockage: float = Field(10, ge=0, le=100)
    initial: float = Field(0, ge=0, le=500)
    inflow: float = Field(0, ge=0, le=30)
    pump: float = Field(0, ge=0, le=20)
    line: float = Field(0, ge=0, le=500)
    target: int = Field(528, ge=0, le=1023)
    barrier: float = Field(0, ge=0, le=5)
    lake: bool = False
    lakeArea: float = Field(100000, ge=1000, le=100000000)
    lakeLevel: float = Field(1, ge=0, le=30)
    crest: float = Field(1.2, ge=0, le=30)
    outlet: float = Field(1, ge=0, le=100)
    grid: Literal[16, 32] = 32
    curve: Literal["Uniform", "Early", "Late"] = "Uniform"


def run(city, s, progress=lambda n: None):
    start = time.time()
    n = s.grid
    width = city.get("width", 1000)
    d = width / n
    area = d * d
    z = (
        np.array(city["z"], float)
        .reshape(n, 32 // n, n, 32 // n)
        .mean((1, 3))
        .flatten()
    )
    target = (s.target // 32 * n // 32) * n + (s.target % 32 * n // 32)
    z[target] += s.barrier
    depth = np.full(n * n, s.initial / 1000)
    storage = depth.sum() * area
    idx = np.arange(n * n).reshape(n, n)
    a = np.r_[idx[:-1].ravel(), idx[:, :-1].ravel()]
    b = np.r_[idx[1:].ravel(), idx[:, 1:].ravel()]
    masks = [cells(o, n) for o in city["objects"]]
    drains = np.zeros_like(depth) + s.capacity
    for o, m in zip(city["objects"], masks):
        if o["kind"] == "drain":
            drains[m] = s.capacity + s.line
    drains *= 1 - s.blockage / 100
    rain = loss = removed = pumped = inlet = 0.0
    lake_volume = s.lakeArea * s.lakeLevel
    lake_input = lake_output = 0.0
    frames = []
    peak = depth.copy()
    arrival = np.where(depth >= 0.1, 0, -1)
    duration = np.zeros_like(arrival)

    # At each face use exchanged volume per unit width over donor depth.
    # Keep the largest outgoing speed per donor cell for screening.
    metro = "width" in city
    vmax = np.zeros_like(depth)
    direction = np.zeros_like(depth)

    def frame(minute):
        frames.append(
            dict(
                lakeLevel=lake_volume / s.lakeArea if s.lake else None,
                minute=minute,
                depth=depth.round(6).tolist(),
                extent=int((depth >= 0.1).sum()) * area,
                maximum=float(depth.max()),
                volume=float(depth.sum() * area),
            )
        )

    frame(0)
    dt = 5
    for step in range(1, s.duration * 12 + 1):
        t = (step - 0.5) / 12 / s.minutes
        intensity = s.rain * (
            {"Uniform": 1, "Early": 2 * (1 - t), "Late": 2 * t}[s.curve] if t < 1 else 0
        )
        depth += intensity * dt / 3600000
        rain += intensity * dt * width**2 / 3600000
        incoming = s.inflow * dt
        if s.lake:
            incoming += intensity * dt / 3600000 * s.lakeArea
            lake_input += incoming
            lake_volume += incoming
            discharge = min(lake_volume, s.outlet * (1 - s.blockage / 100) * dt)
            lake_volume -= discharge
            lake_output += discharge
            incoming = max(0, lake_volume - s.crest * s.lakeArea)
            lake_volume -= incoming
        depth[target] += incoming / area
        inlet += incoming
        f = np.minimum(
            depth,
            s.infiltration
            * (1 - s.saturation / 100)
            * (1 - s.impervious / 100)
            * dt
            / 3600000,
        )
        depth -= f
        loss += f.sum() * area
        q = np.minimum(depth, drains * dt / 3600000)
        depth -= q
        removed += q.sum() * area
        p = min(depth[target], s.pump * dt / area)
        depth[target] -= p
        pumped += p * area
        head = z + depth
        dh = head[a] - head[b]
        src = np.where(dh > 0, a, b)
        dst = np.where(dh > 0, b, a)
        mobile = np.minimum(depth[src], abs(dh))
        flux = np.minimum(
            0.12 * mobile, dt / d / 0.06 * mobile ** (5 / 3) * np.sqrt(abs(dh) / d)
        )
        if metro:
            speed = flux * d / dt / np.maximum(depth[src], 1e-9)
            speed[depth[src] < 0.005] = 0
            prior = vmax.copy()
            np.maximum.at(vmax, src, speed)
            mask = (speed == vmax[src]) & (speed > prior[src])
            direction[src[mask]] = dst[mask] - src[mask]
        depth += np.bincount(dst, flux, n * n) - np.bincount(src, flux, n * n)
        peak = np.maximum(peak, depth)
        wet = depth >= 0.1
        arrival[(arrival < 0) & wet] = step * dt
        duration += wet * dt
        if step % 12 == 0:
            if not np.isfinite(depth).all() or depth.min() < 0:
                raise ValueError("Unstable solution")
            if (
                step // 12 % max(1, (s.duration + 89) // 90) == 0
                or step == s.duration * 12
            ):
                frame(step // 12)
            progress(step * 100 // (12 * s.duration))
    residual = storage + rain + inlet - loss - removed - pumped - depth.sum() * area
    if abs(residual) > 0.001:
        raise ValueError("Water balance failed")
    impacts = [float(peak[m].max()) if m else None for m in masks]
    counts = {
        k: sum(
            1
            for o, h in zip(city["objects"], impacts)
            if o["kind"] == k and h != None and h >= 0.1
        )
        for k in ["road", "building"]
    }
    return dict(
        **(
            dict(maxFaceSpeed=vmax.tolist(), flowOffset=direction.astype(int).tolist())
            if metro
            else {}
        ),
        reservoir=(
            dict(input=lake_input, outlet=lake_output, storage=lake_volume, spill=inlet)
            if s.lake
            else None
        ),
        terrain=city.get("terrain"),
        s=s.model_dump(),
        version="FT-1",
        dataset=hashlib.sha256(json.dumps(city, sort_keys=True).encode()).hexdigest(),
        imports=city.get("imports", []),
        started=start,
        seconds=time.time() - start,
        dt=dt,
        boundary="closed",
        status="Simulated • unvalidated",
        frames=frames,
        arrival=arrival.tolist(),
        duration=duration.tolist(),
        peak=peak.tolist(),
        impacts=impacts,
        counts=counts,
        balance=dict(
            initial=storage,
            rain=rain,
            inlet=inlet,
            infiltration=loss,
            drainage=removed,
            pump=pumped,
            stored=depth.sum() * area,
            residual=residual,
        ),
    )
