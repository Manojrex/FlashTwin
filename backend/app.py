import json, sqlite3, os, uuid, time
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request, WebSocket
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

db = Path(os.getenv("FLASH_DB", "flash.db"))


def query(sql, *args):
    with sqlite3.connect(db) as con:
        return con.execute(sql, args).fetchall()


query(
    "CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,project TEXT,kind TEXT,created REAL,body TEXT)"
)
query("CREATE INDEX IF NOT EXISTS timeline ON records(project,kind,created)")


def save(project, kind, data):
    key = uuid.uuid4().hex
    query(
        "INSERT INTO records VALUES (?,?,?,?,?)",
        key,
        project,
        kind,
        time.time(),
        json.dumps(data, allow_nan=False),
    )
    return key


app = FastAPI(title="FlashTwin")
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)


@app.middleware("http")
async def local(req: Request, next):
    if req.method == "POST" and (
        req.headers.get("origin") not in (None, "http://" + req.headers["host"])
        or req.headers.get("content-type") != "application/json"
        or int(req.headers.get("content-length", "9999999")) > 3000000
    ):
        from fastapi.responses import PlainTextResponse

        return PlainTextResponse("Use local JSON under 3 MB", 400)
    return await next(req)


@app.get("/health")
def health():
    return dict(
        database=query("SELECT count(*) FROM records")[0][0], bytes=db.stat().st_size
    )


from .gis import city, demo, convert


def area(project):
    if project not in ("Bellandur", "Demo"):
        raise HTTPException(404)
    obj = demo() if project == "Demo" else {**city, "objects": city["objects"].copy()}
    for key, body in query(
        "SELECT id,body FROM records WHERE project=? AND kind='layer' ORDER BY created",
        project,
    ):
        obj["objects"].extend(convert(json.loads(body)))
        obj.setdefault("imports", []).append(key)
    dem = query(
        "SELECT id,body FROM records WHERE project=? AND kind='terrain' ORDER BY created DESC LIMIT 1",
        project,
    )
    if dem:
        t = json.loads(dem[0][1])
        obj.update(
            z=t["z"], terrain=dict(id=dem[0][0], source=t["source"], datum=t["datum"])
        )
    return obj


@app.get("/city/{project}")
def get_city(project: str):
    return area(project)


@app.post("/layer/{project}")
def layer(project: str, fc: dict):
    a = area(project)
    try:
        n = len(convert(fc))
        if n + len(a["objects"]) > 5000:
            raise ValueError
        return dict(id=save(project, "layer", fc), count=n)
    except Exception:
        raise HTTPException(
            422,
            "Use valid WGS84 features inside the study square with properties.kind. Max 5000 total.",
        )


import asyncio, threading, httpx
from pydantic import BaseModel, Field, ValidationError
from typing import Literal
from .model import Scenario, run

lock = threading.Lock()


@app.websocket("/simulate/{project}")
async def simulate(ws: WebSocket, project: str):
    if ws.headers.get("origin") not in (None, "http://" + ws.headers["host"]):
        return await ws.close()
    await ws.accept()
    try:
        s = Scenario.model_validate_json(await asyncio.wait_for(ws.receive_text(), 15))
        if s.minutes > s.duration:
            raise ValueError
        c = area(project)
    except Exception:
        await ws.send_json(dict(error="Check input ranges. Storm must fit simulation."))
        return await ws.close()
    if not lock.acquire(False):
        await ws.send_json(dict(error="Worker busy. Retry shortly."))
        return await ws.close()
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()

    def work():
        try:
            result = run(c, s, lambda i: loop.call_soon_threadsafe(queue.put_nowait, i))
            key = save(project, "run", result)
            loop.call_soon_threadsafe(queue.put_nowait, key)
        except Exception:
            import logging

            logging.exception("Simulation failed")
            loop.call_soon_threadsafe(queue.put_nowait, None)
        finally:
            lock.release()

    threading.Thread(target=work, daemon=True).start()
    while True:
        item = await queue.get()
        if type(item) == int:
            await ws.send_json(dict(progress=item))
        else:
            await ws.send_json(
                dict(id=item)
                if item
                else dict(error="Simulation failed. Check console and database.")
            )
            return await ws.close()


class Note(BaseModel):
    kind: Literal["reading", "incident", "sensor", "annotation"]
    name: str = Field(min_length=1, max_length=160)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    value: float | None = Field(None, allow_inf_nan=False)
    unit: str = Field("", max_length=24)
    parent: str = Field("", max_length=40)
    source: Literal["User-created", "Simulated", "Imported"] = "User-created"


@app.post("/notes/{project}")
def notes(project: str, n: Note):
    area(project)
    if n.kind == "reading" and (
        n.value is None
        or not query(
            "SELECT id FROM records WHERE id=? AND project=? AND kind='sensor'",
            n.parent,
            project,
        )
    ):
        raise HTTPException(422, "Register this sensor first")
    return dict(id=save(project, n.kind, n.model_dump()))


@app.get("/records/{project}")
def records(project: str):
    return [
        dict(id=i, kind=k, time=t, **json.loads(body))
        for i, k, t, body in query(
            """SELECT id,kind,created,CASE WHEN kind='run' THEN json_object('s',json_extract(body,'$.s'),'counts',json_extract(body,'$.counts'),'maximum',(SELECT max(value) FROM json_each(records.body,'$.peak')),'stored',json_extract(body,'$.balance.stored'),'dataset',json_extract(body,'$.dataset')) WHEN kind IN ('layer','terrain') THEN '{}' ELSE body END FROM records WHERE project=? ORDER BY created DESC""",
            project,
        )
    ]


@app.get("/item/{key}")
def item(key: str):
    rows = query("SELECT body FROM records WHERE id=?", key)
    if not rows:
        raise HTTPException(404, "Missing record")
    return json.loads(rows[0][0])


@app.post("/weather")
def weather():
    try:
        with httpx.Client(timeout=10) as client:
            r = client.get(
                "https://api.open-meteo.com/v1/forecast",
                params=dict(
                    latitude=city["lat"],
                    longitude=city["lon"],
                    current="temperature_2m,relative_humidity_2m,rain,wind_speed_10m",
                    hourly="rain",
                    forecast_days=1,
                    timezone="Asia/Kolkata",
                ),
            )
            a = r.raise_for_status().json()
            if not a["current"]["time"] or len(a["hourly"]["rain"]) != 24:
                raise ValueError
            return a
    except Exception:
        raise HTTPException(502, "Weather unavailable. Check internet and try again.")


class Prompt(BaseModel):
    text: str = Field(min_length=1, max_length=400)


@app.post("/interpret")
def interpret(p: Prompt):
    if not os.getenv("FLASH_ENDPOINT"):
        raise HTTPException(409, "No provider configured")
    try:
        r = httpx.post(
            os.environ["FLASH_ENDPOINT"],
            headers={"Authorization": "Bearer " + os.getenv("FLASH_KEY", "local")},
            json=dict(
                model=os.environ["FLASH_MODEL"],
                messages=[
                    dict(
                        role="system",
                        content="Return only one verb: explain, drains, report, compare, buildings, roads. Use unknown otherwise.",
                    ),
                    dict(role="user", content=p.text),
                ],
            ),
            timeout=20,
        )
        data = r.raise_for_status().json()
        verb = data["choices"][0]["message"]["content"].strip().lower()
        if verb not in ["explain", "drains", "report", "compare", "buildings", "roads"]:
            raise ValueError
        return dict(verb=verb, tokens=data.get("usage", {}).get("total_tokens"))
    except Exception:
        raise HTTPException(502, "Could not interpret. Try a local command.")


class Terrain(BaseModel):
    source: str = Field(min_length=1, max_length=150)
    datum: str = Field(min_length=1, max_length=60)
    z: list[list[float]]


@app.post("/terrain/{project}")
def terrain(project: str, t: Terrain):
    area(project)
    if len(t.z) != 32 or any(
        len(row) != 32 or any(not -500 <= z <= 9000 for z in row) for row in t.z
    ):
        raise HTTPException(422, "Expected complete 32 × 32 grid in metres")
    return dict(id=save(project, "terrain", t.model_dump()))


from .routing import path


class Journey(BaseModel):
    start: tuple[float, float]
    finish: tuple[float, float]


@app.post("/route/{project}/{key}")
def route(project: str, key: str, j: Journey):
    if not query(
        "SELECT id FROM records WHERE project=? AND id=? AND kind='run'", project, key
    ):
        raise HTTPException(404)
    r = item(key)
    current = area(project)
    if current.get("imports", []) != r["imports"] or current.get("terrain") != r.get(
        "terrain"
    ):
        raise HTTPException(409, "Run a new simulation after data changes.")
    answer = path(current, r["peak"], j.start, j.finish)
    if not answer:
        raise HTTPException(
            422,
            "No connection. Select two distinct road vertices within 100 m or try another storm.",
        )
    return answer


from .visual import install
install(app)
from .metro import install_metro
install_metro(app,db)
app.mount("/", StaticFiles(directory="frontend/dist", html=True))
