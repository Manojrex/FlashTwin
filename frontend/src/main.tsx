import {Metro} from "./Metro"
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Layers,
  CloudRain,
  Waves,
  ScanLine,
  RadioTower,
  FlaskConical,
  MapPin,
  History,
  Play,
  Pause,
  StepBack,
  StepForward,
  Download,
  ChevronRight,
  ChevronLeft,
  Orbit,
  FileText,
  Command,
  TriangleAlert,
  ChartNoAxesCombined,
  Cable,
  Mountain,
  Wind,
} from "lucide-react";
import { MapView, type City, type Pick } from "./Map";
import {
  defaults,
  api,
  compute,
  fmt,
  date,
  presets,
  type Scenario,
  type Entry,
  type Run,
} from "./api";
import "./style.css";

const tabs = [
  "City overview",
  "Inspect",
  "Flood lab",
  "Impact",
  "Compare",
  "Subsurface",
  "Terrain & water",
  "GIS studio",
  "Environment",
  "Sensors",
  "Incidents",
  "Run history",
  "Flash Assistant",
  "Report",
  "System",
];
const icons = [
  Orbit,
  ScanLine,
  CloudRain,
  Waves,
  ChartNoAxesCombined,
  Cable,
  Mountain,
  Layers,
  Wind,
  RadioTower,
  TriangleAlert,
  History,
  Command,
  FileText,
  Activity,
];
const pct = (v: number) => fmt(v * 100) + "%";
function App() {
  const [project, setProject] = useState("Bellandur"),
    [city, setCity] = useState<City>(),
    [entries, list] = useState<Entry[]>([]);
  const [tab, go] = useState(0),
    [open, toggle] = useState(true),
    [s, edit] = useState(defaults),
    [result, setRun] = useState<Run>(),
    [progress, busy] = useState(-1);
  const [index, seek] = useState(0),
    [playing, play] = useState(false),
    [speed, rate] = useState(1),
    [hidden, hide] = useState<string[]>([]),
    [quality, gpu] = useState(() => {
      const c = document.createElement("canvas"),
        gl = c.getContext("webgl2");
      if (!gl) return 0.75;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const sw =
        ext &&
        /swiftshader|llvmpipe|software/i.test(
          gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        );
      const low =
        gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192 ||
        navigator.hardwareConcurrency <= 4;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return sw ? 0.75 : low ? 1 : 1.5;
    });
  const [origin, mark] = useState<Pick>(),
    [journey, route] = useState<{ points: number[][]; length: number }>();
  const [pick, select] = useState<Pick>(),
    [message, notify] = useState(""),
    [assistant, answer] = useState(""),
    [command, ask] = useState(""),
    [compare, choose] = useState<string[]>([]);
  const [weather, forecast] = useState<{
      current: Record<string, number | string>;
      current_units: Record<string, string>;
      hourly: { rain: number[] };
    }>(),
    [health, status] = useState<{ database: number; bytes: number }>();
  const [note, write] = useState(""),
    [value, reading] = useState(0),
    [unit, units] = useState("mm"),
    [sensor, link] = useState(""),
    [query, search] = useState("");
  useEffect(() => {
    mark(undefined);
    route(undefined);
  }, [project, result, city]);
  const demo = project === "Demo";
  const refresh = async () => list(await api<Entry[]>("records/" + project));
  const reload = async () => {
    setCity(await api<City>("city/" + project));
    await refresh();
  };
  function attempt(task: () => Promise<unknown>) {
    notify("");
    task().catch((e) => notify(String(e)));
  }
  useEffect(() => {
    attempt(reload);
  }, [project]);
  useEffect(() => {
    const check = () =>
      api<{ database: number; bytes: number }>("health")
        .then(status)
        .catch(() => status(undefined));
    check();
    const t = setInterval(check, 10000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (playing && result) {
      if (index >= result.frames.length - 1) {
        play(false);
        return;
      }
      const timer = setTimeout(() => seek(index + 1), 220 / speed);
      return () => clearTimeout(timer);
    }
  }, [playing, index, speed, result]);
  function show(i: number) {
    go(i);
    toggle(true);
  }
  const frame = result?.frames[index],
    runs = entries.filter((e) => e.kind === "run"),
    sensors = entries.filter((e) => e.kind === "sensor");
  const mode = tabs[tab],
    obj = pick && city?.objects[pick.id],
    objs = city?.objects || [];
  const total = (k: string) => objs.filter((o) => o.kind === k).length;
  const lat = (city?.lat || 0) - (pick?.y || 0) / 111320,
    lon = (city?.lon || 0) + (pick?.x || 0) / 108500;
  const cell = (n: number) => {
    const f = (x: number) =>
      Math.max(0, Math.min(n - 1, Math.floor(((x + 500) * n) / 1000)));
    return f(pick?.x || 0) + n * f(pick?.y || 0);
  };
  const change = (v: Partial<Scenario>) => edit({ ...s, ...v });
  async function load(id: string) {
    const r = await api<Run>("item/" + id);
    if (r.terrain?.id !== city?.terrain?.id)
      throw Error(
        "Terrain version differs. Restore the matching terrain to replay or export the archived JSON.",
      );
    setRun({ ...r, id });
    edit(r.s);
    play(false);
    seek(r.frames.length - 1);
    return { ...r, id };
  }
  async function simulate(input = s) {
    if (input.minutes > input.duration || input.rain > 300 || input.rain < 0)
      throw Error("Check rainfall and duration.");
    busy(0);
    play(false);
    try {
      const id = await compute(project, input, busy);
      const r = await load(id);
      await refresh();
      choose([id, ...compare.filter((i) => i !== id)].slice(0, 4));
      show(3);
      return r;
    } finally {
      busy(-1);
    }
  }
  const exportRun = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ project, ...result })], {
        type: "application/json",
      }),
    );
    a.download = "FlashTwin-" + result.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const stat = (title: string, val: React.ReactNode) => (
    <div className="row" key={title}>
      <span>{title}</span>
      <strong>{val}</strong>
    </div>
  );
  const metric = (title: string, val: React.ReactNode) => (
    <div className="metric">
      <small>{title}</small>
      <b>{val}</b>
    </div>
  );
  const field = (k: keyof Scenario, title: string, max: number, min = 0) => (
    <label key={k}>
      {title}
      <input
        required
        type="number"
        min={min}
        max={max}
        step={["duration", "minutes", "target"].includes(k) ? 1 : "any"}
        value={String(s[k])}
        onChange={(e) => change({ [k]: +e.target.value })}
      />
    </label>
  );
  const runButton = (
    <button className="primary" disabled={progress >= 0} type="submit">
      <Play size={15} fill="currentColor" />
      {progress < 0 ? "Run simulation" : progress + "% · Computing"}
    </button>
  );
  const need = (
    <>
      <p>Run a rainfall scenario or open a saved result.</p>
      <button onClick={() => show(2)}>Open flood lab</button>
    </>
  );
  const source =
    (city?.terrain
      ? "Imported surface · " +
        city.terrain.source +
        " / " +
        city.terrain.datum +
        " · "
      : "") +
    (demo
      ? "Simulated city · synthetic basin"
      : "Imported · OpenFreeMap / OpenMapTiles © OpenStreetMap contributors " +
        (city?.terrain ? "" : "· Copernicus GLO-30"));
  const summary = (r: Run) =>
    r.counts.building +
    " building footprints and " +
    r.counts.road +
    " road segments intersect cells reaching 10 cm. " +
    fmt(r.balance.rain + r.balance.inlet + r.balance.initial) +
    " m³ entered or was initially stored. Drainage removed " +
    fmt(r.balance.drainage) +
    " m³, infiltration " +
    fmt(r.balance.infiltration) +
    " m³ and pumping " +
    fmt(r.balance.pump) +
    " m³. Closed boundaries retain " +
    fmt(r.balance.stored) +
    " m³.";
  const report = result && (
    <section className="report">
      <small>{project} / SIMULATED</small>
      <h3>{result.s.name}</h3>
      <p>{summary(result)}</p>
      {result.reservoir &&
        Object.entries(result.reservoir).map(([k, v]) =>
          stat("Lake " + k + " · m³", fmt(v)),
        )}
      {stat("Peak depth", fmt(Math.max(...result.peak)) + " m")}
      {stat(
        "Largest sampled extent",
        pct(Math.max(...result.frames.map((f) => f.extent)) / 1e6),
      )}
      {stat("Balance error", result.balance.residual.toExponential(2) + " m³")}
      {stat("Runtime", fmt(result.seconds) + " s")}
      <p>
        FT-1 · {date(result.started)} · 5 s step · {1000 / result.s.grid} m
        cells · closed domain
      </p>
      <p>
        {source}. Heights estimated. No calibrated drainage or catchment.
        Exposure screening only. No operational warnings.
      </p>
      <code>
        {result.id}
        <br />
        {result.dataset}
      </code>
      {Object.entries(result.s).map(([k, v]) => stat(k, String(v)))}
    </section>
  );
  async function execute(text: string) {
    answer("Working…");
    const q = text.toLowerCase(),
      match = q.match(/(\d+(?:\.\d+)?)\s*mm/);
    if (match) {
      const hours = +(
        q.match(/(\d+(?:\.\d+)?)\s*h/)?.[1] || (/two hours/.test(q) ? 2 : 1)
      );
      if (hours <= 0 || hours > 4) throw Error("Use 0–4 hours.");
      const r = await simulate({
        ...s,
        name: "Assistant storm",
        rain: +match[1] / (/\/h|per hour/.test(q) ? 1 : hours),
        minutes: Math.round(60 * hours),
        duration: Math.round(60 * hours),
        curve: "Uniform",
      });
      answer("Simulation saved. " + summary(r));
      return;
    }
    if (q.includes("compare") && q.includes("block")) {
      const a = await simulate({ ...s, name: "Unblocked", blockage: 0 });
      const b = await simulate({
        ...s,
        name: "Blocked",
        blockage: +(q.match(/(\d+)\s*%/)?.[1] || 50),
      });
      choose([a.id, b.id]);
      show(4);
      answer(
        "Two runs saved. Change in final storage: " +
          fmt(b.balance.stored - a.balance.stored) +
          " m³.",
      );
      return;
    }
    if (/drain|underground/.test(q)) {
      show(5);
      answer("Found " + total("drain") + " drain lines.");
      return;
    }
    if (q.includes("compare")) {
      show(4);
      answer(runs.length + " saved runs.");
      return;
    }
    if (!result) {
      answer("Run a storm first.");
      return;
    }
    if (/report/.test(q)) {
      show(13);
      answer("Report generated from " + result.id);
      return;
    }
    if (/building|road|street|explain|impact/.test(q)) {
      show(3);
      answer(summary(result));
      return;
    }
    answer("Unsupported command. Try the examples.");
  }
  async function record(kind: string) {
    const parent = kind === "reading" ? sensor : "";
    const item = sensors.find((e) => e.id === parent);
    if (!item && !note.trim()) throw Error("Enter a description.");
    const r = await api<{ id: string }>("notes/" + project, {
      kind,
      parent,
      name: item?.name || note,
      lat: item?.lat ?? lat,
      lon: item?.lon ?? lon,
      value,
      unit: item?.unit || unit,
      source: demo ? "Simulated" : "User-created",
    });
    if (kind === "sensor") link(r.id);
    write("");
    await refresh();
  }
  const selection = pick && (
    <>
      <small>
        {obj?.source || "Terrain"} · {obj?.kind || "Surface"}
      </small>
      <h3>
        {lat.toFixed(5)}° N &nbsp; {lon.toFixed(5)}° E
      </h3>
      {stat("Surface elevation", fmt(pick.z) + " m")}
      {obj?.kind === "building" && stat("Estimated height", obj.h + " m")}
      {obj && <code>{JSON.stringify(obj.props)}</code>}
      {result && (
        <>
          {stat(
            "Cell depth now",
            fmt(frame!.depth[cell(result.s.grid)] * 100) + " cm",
          )}
          {stat(
            "First ≥10 cm",
            result.arrival[cell(result.s.grid)] < 0
              ? "Never"
              : result.arrival[cell(result.s.grid)] + " s",
          )}
          {stat(
            "Time ≥10 cm",
            fmt(result.duration[cell(result.s.grid)] / 60) + " min",
          )}
          {obj &&
            stat(
              "Feature peak",
              result.impacts[pick.id] == null
                ? "Outside run"
                : fmt(result.impacts[pick.id] * 100) + " cm",
            )}
        </>
      )}
      <button
        onClick={() => {
          change({ target: cell(32) });
          show(2);
        }}
      >
        Target this cell for planning
      </button>
    </>
  );
  const switches = (
    <>
      {["building", "road", "water", "channel", "drain"].map((k) => (
        <label key={k}>
          {k} · {total(k)}
          <input
            type="checkbox"
            checked={!hidden.includes(k)}
            onChange={() =>
              hide(
                hidden.includes(k)
                  ? hidden.filter((t) => t !== k)
                  : [...hidden, k],
              )
            }
          />
        </label>
      ))}
    </>
  );
  function panel() {
    switch (tab) {
      case 0:
        return (
          <>
            <small>STUDY AREA / 01</small>
            <h2>{demo ? "Synthetic basin" : "Bellandur"}</h2>
            <p>
              {demo
                ? "Simulated terrain, drains and streets"
                : "Bengaluru · Karnataka, India"}
              <br />
              1.00 km² &nbsp; / &nbsp; {city?.lat}° N &nbsp; {city?.lon}° E
            </p>
            <div className="metrics">
              {metric("Buildings", fmt(total("building")))}
              {metric("Road segments", total("road"))}
              {metric("Water polygons", total("water"))}
              {metric("Saved runs", runs.length)}
            </div>
            <h3>Simulation workspace</h3>
            <p>
              {s.name} · {fmt(s.rain)} mm/h · {s.minutes} min
            </p>
            <button className="primary" onClick={() => show(2)}>
              Configure rainfall <ChevronRight size={16} />
            </button>
            <h3>Visible layers</h3>
            {switches}
            <p>
              Click a feature to inspect it. Drag to orbit, scroll to zoom and
              right-drag to pan.
            </p>
          </>
        );
      case 1:
        return (
          <>
            {selection || <p>Click a building, road or surface in the map.</p>}
            <h3>Search map attributes</h3>
            <input
              placeholder="Class, source ID or kind"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query &&
              objs
                .map((o, id) => ({ o, id }))
                .filter(({ o }) =>
                  JSON.stringify([o.kind, o.props, o.source])
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .slice(0, 12)
                .map(({ o, id }) => (
                  <button
                    key={id}
                    onClick={() => {
                      const [x, y] = o.pts[0];
                      select({
                        id,
                        x,
                        y,
                        z: city!.z[Math.min(31, Math.floor((y + 500) * 0.032))][
                          Math.min(31, Math.floor((x + 500) * 0.032))
                        ],
                      });
                    }}
                  >
                    {o.kind} #{id} · {o.source}
                  </button>
                ))}
          </>
        );
      case 2:
        return (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              attempt(() => simulate());
            }}
          >
            <select
              value=""
              onChange={(e) =>
                edit({
                  ...defaults,
                  ...presets[e.target.value],
                  name: e.target.value,
                })
              }
            >
              <option value="" disabled>
                Load scenario preset
              </option>
              {Object.keys(presets).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <input
              required
              maxLength={64}
              value={s.name}
              onChange={(e) => change({ name: e.target.value })}
            />
            <h3>Storm profile</h3>
            {field("rain", "Mean rain · mm/h", 300)}
            {field("minutes", "Storm · min", 240, 1)}
            {field("duration", "Simulation · min", 360, 1)}
            <label>
              Distribution
              <select
                value={s.curve}
                onChange={(e) => change({ curve: e.target.value })}
              >
                {["Uniform", "Early", "Late"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {field("capacity", "Drainage · mm/h", 300)}
            {field("blockage", "Blockage · %", 100)}
            <details>
              <summary>Soil & surface</summary>
              {field("impervious", "Impervious · %", 100)}
              {field("saturation", "Saturation · %", 100)}
              {field("infiltration", "Infiltration · mm/h", 100)}
              {field("initial", "Initial water · mm", 500)}
            </details>
            <details>
              <summary>Infrastructure planning</summary>
              <p>
                Hypothetical changes. Pick a location in Inspect to set the
                cell. Drain bonus applies to all drain lines ({total("drain")}).
              </p>
              {field("target", "Cell · row-major 32²", 1023)}
              {field("pump", "Pump · m³/s", 20)}
              {field("inflow", "External inlet · m³/s", 30)}
              {field("barrier", "Raise cell · m", 5)}
              {field("line", "Drain bonus · mm/h", 500)}
            </details>
            <details>
              <summary>Hypothetical upstream lake</summary>
              <label>
                Route external inlet via lake
                <input
                  type="checkbox"
                  checked={s.lake}
                  onChange={(e) => change({ lake: e.target.checked })}
                />
              </label>
              {s.lake && (
                <>
                  {field("lakeArea", "Area · m²", 100000000, 1000)}
                  {field("lakeLevel", "Initial level · m", 30)}
                  {field("crest", "Spill crest · m", 30)}
                  {field("outlet", "Outlet · m³/s", 100)}
                  <p>
                    Rain and external inflow fill a separate reservoir. Only
                    spill enters the target cell. No measured lake geometry.
                  </p>
                </>
              )}
            </details>
            <label>
              Cell width
              <select
                value={s.grid}
                onChange={(e) => change({ grid: +e.target.value })}
              >
                <option value={32}>31.25 m</option>
                <option value={16}>62.5 m</option>
              </select>
            </label>
            {runButton}
            <p>
              Each run saves a new copy. Inputs are hypothetical. Closed domain,
              unvalidated model.
            </p>
          </form>
        );
      case 3:
        return result ? (
          <>
            <small>FULL RUN / {result.s.name}</small>
            <div className="metrics">
              {metric("Peak depth", fmt(Math.max(...result.peak)) + " m")}
              {metric(
                "Max sampled area",
                pct(Math.max(...result.frames.map((f) => f.extent)) / 1e6),
              )}
              {metric("Buildings", result.counts.building)}
              {metric("Road segments", result.counts.road)}
            </div>
            <p>
              Potential exposure at ≥10 cm in any intersecting cell. No
              vulnerability, damage or safety classification.
            </p>
            <button onClick={() => show(4)}>Compare runs</button>{" "}
            <button onClick={() => show(13)}>Report</button>
            <h3>Highest exposure · peak depth</h3>
            {result.impacts
              .map((h, id) => ({ h, id }))
              .filter(
                ({ h, id }) =>
                  h >= 0.1 && ["road", "building"].includes(objs[id]?.kind),
              )
              .sort((a, b) => b.h - a.h)
              .slice(0, 30)
              .map(({ h, id }) =>
                stat(objs[id].kind + " #" + id, fmt(h) + " m"),
              )}
          </>
        ) : (
          need
        );
      case 4:
      case 11:
        return (
          <>
            {!runs.length ? (
              need
            ) : (
              <>
                <p>
                  {tab === 4
                    ? "Select 2–4 saved simulations. Changes refer to the first checked run below."
                    : "Open any run to replay or edit a copy."}
                </p>
                {runs
                  .filter((e) => compare.includes(e.id) && tab === 4)
                  .map((e, i, all) => (
                    <article key={e.id}>
                      <small>
                        {i ? "COMPARISON" : "BASELINE"} · {e.s.name}
                      </small>
                      {stat("Peak · m", fmt(e.maximum))}
                      {stat("Final volume · m³", fmt(e.stored))}
                      {stat(
                        "Buildings / roads",
                        e.counts.building + " / " + e.counts.road,
                      )}
                      {i > 0 && (
                        <>
                          {stat(
                            "Δ storage · m³",
                            fmt(e.stored - all[0].stored),
                          )}
                          {stat(
                            "Δ buildings / roads",
                            e.counts.building -
                              all[0].counts.building +
                              " / " +
                              (e.counts.road - all[0].counts.road),
                          )}
                          {e.dataset !== all[0].dataset && (
                            <p>Different datasets</p>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                {runs.map((e) => (
                  <label key={e.id}>
                    <a download="run.json" href={"/item/" + e.id}>
                      JSON
                    </a>
                    <button
                      onClick={() =>
                        attempt(async () => {
                          await load(e.id);
                          show(3);
                        })
                      }
                    >
                      {e.s.name} · {date(e.time)}
                    </button>
                    {tab === 4 && (
                      <input
                        type="checkbox"
                        checked={compare.includes(e.id)}
                        disabled={
                          !compare.includes(e.id) && compare.length >= 4
                        }
                        onChange={() =>
                          choose(
                            compare.includes(e.id)
                              ? compare.filter((i) => i !== e.id)
                              : [...compare, e.id],
                          )
                        }
                      />
                    )}
                  </label>
                ))}
              </>
            )}
          </>
        );
      case 5:
        return (
          <>
            {stat("Drain lines", total("drain"))}
            {stat("Surface channels", total("channel"))}
            <p>
              {!total("drain")
                ? "No underground survey supplied. Import drain lines in GIS studio or switch to Demo."
                : "Drain lines shown at illustrative depth. No surveyed invert heights."}{" "}
              Cyan channels are surface features.
            </p>
            {selection}
            <button onClick={() => show(7)}>GIS studio</button>
          </>
        );
      case 6:
        return (
          <>
            {stat("Lowest surface", fmt(Math.min(...city!.z.flat())) + " m")}
            {stat("Highest surface", fmt(Math.max(...city!.z.flat())) + " m")}
            {stat("Water polygons", total("water"))}
            <p>
              {city?.terrain?.source ||
                (demo ? "Synthetic bowl" : "Copernicus DSM · ~30 m · EGM2008")}
              . Study and model boundaries coincide. No full lake catchment. An
              external inlet can test hypothetical overflow at a selected cell.
            </p>
            {frame?.lakeLevel != null &&
              stat("Simulated lake level", fmt(frame.lakeLevel) + " m")}
            {switches}
          </>
        );
      case 7:
        return (
          <>
            <h3>Terrain grid</h3>
            <p>
              32 × 32 JSON grid, north to south. See README. Switching terrain
              limits replay of earlier runs.
            </p>
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && confirm("Use this elevation surface for future runs?"))
                  attempt(async () => {
                    if (f.size > 100000) throw Error("Grid too large");
                    await api("terrain/" + project, JSON.parse(await f.text()));
                    setRun(undefined);
                    play(false);
                    seek(0);
                    await reload();
                    select(undefined);
                    notify("Grid loaded");
                  });
              }}
            />
            <h3>Vector data</h3>
            <p>
              Append WGS84 GeoJSON inside the study square. Polygon kinds:
              building, water. LineString kinds: road, channel, drain. Set
              properties.kind. Back up before importing.
            </p>
            <input
              type="file"
              accept=".json,.geojson"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && confirm("Append these features to " + project + "?"))
                  attempt(async () => {
                    if (f.size > 2900000) throw Error("File too large");
                    const a = await api<{ count: number }>(
                      "layer/" + project,
                      JSON.parse(await f.text()),
                    );
                    await reload();
                    select(undefined);
                    notify(a.count + " features imported");
                  });
              }}
            />
            {switches}
            {entries
              .filter((e) => e.kind === "layer")
              .map((e) => (
                <a key={e.id} download="layer.geojson" href={"/item/" + e.id}>
                  Imported {date(e.time)}
                </a>
              ))}
          </>
        );
      case 8:
        return (
          <>
            <p>
              Open-Meteo · gridded model estimate for Bellandur. Sends study
              centre coordinates on request. Independent of simulation.
            </p>
            <button
              disabled={demo}
              onClick={() =>
                attempt(async () => {
                  forecast(undefined);
                  forecast(await api("weather", {}));
                })
              }
            >
              Fetch current weather
            </button>
            {demo && <p>Switch to Bellandur to fetch weather.</p>}
            {weather && (
              <>
                {Object.entries(weather.current).map(([k, v]) =>
                  stat(k, v + " " + weather.current_units[k]),
                )}
                <h3>Hourly model rain · IST</h3>
                {weather.hourly.rain.map((v, i) => stat(i + ":00", v + " mm"))}
              </>
            )}
          </>
        );
      case 9:
      case 10:
        return (
          <>
            <p>
              {demo ? "Simulated" : "Manual local log"} · {lat.toFixed(5)},{" "}
              {lon.toFixed(5)}. Select a map location first to move from centre.
              No dispatch.
            </p>
            {tab === 10 && (
              <>
                <h3>Simulated road connectivity</h3>
                <p>
                  Run a scenario. Click a road, set the start, then click a
                  destination. Excludes segments touching peak depth ≥10 cm.
                  Simplified graph ignores bridges and traffic rules. Never use
                  for navigation.
                </p>
                <button
                  disabled={!pick || !result}
                  onClick={() => {
                    mark(pick);
                    route(undefined);
                  }}
                >
                  Set route start
                </button>
                <button
                  disabled={!origin || !pick || !result || origin === pick}
                  onClick={() =>
                    attempt(async () => {
                      route(undefined);
                      route(
                        await api("route/" + project + "/" + result!.id, {
                          start: [origin!.x, origin!.y],
                          finish: [pick!.x, pick!.y],
                        }),
                      );
                    })
                  }
                >
                  Compute shortest connection
                </button>
                {journey && stat("Model path", fmt(journey.length) + " m")}
              </>
            )}
            {tab === 9 && (
              <select value={sensor} onChange={(e) => link(e.target.value)}>
                <option value="">Register a sensor</option>
                {sensors.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            )}
            {(tab === 10 || !sensor) && (
              <input
                placeholder={
                  tab === 10 ? "Incident / priority / team" : "Sensor label"
                }
                maxLength={160}
                value={note}
                onChange={(e) => write(e.target.value)}
              />
            )}
            {tab === 9 && (
              <>
                {!sensor && (
                  <label>
                    Units
                    <input
                      value={unit}
                      onChange={(e) => units(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  {sensor ? "Reading" : "High threshold"}
                  <input
                    type="number"
                    value={value}
                    onChange={(e) => reading(+e.target.value)}
                  />
                </label>
              </>
            )}
            <button
              onClick={() =>
                attempt(() =>
                  record(
                    tab === 10 ? "incident" : sensor ? "reading" : "sensor",
                  ),
                )
              }
            >
              {tab === 10
                ? "Log incident"
                : sensor
                  ? "Store reading"
                  : "Register"}
            </button>
            {entries
              .filter((e) =>
                tab === 10
                  ? e.kind === "incident"
                  : e.kind === "reading" && e.parent === sensor,
              )
              .map((e) => (
                <article key={e.id}>
                  {e.name} {tab === 9 && e.value + " " + e.unit}{" "}
                  {tab === 9 &&
                    e.value >= sensors.find((i) => i.id === sensor)!.value &&
                    "· HIGH"}
                  <p>
                    {date(e.time)} · {e.source}
                    <br />
                    {e.lat.toFixed(5)}, {e.lon.toFixed(5)}
                  </p>
                </article>
              ))}
          </>
        );
      case 12:
        return (
          <>
            <p>Local command parser. Try a command below or enter your own.</p>
            {[
              "Simulate 100 mm over two hours",
              "Compare normal and 50% blockage",
              "Show drains",
              "Explain impact",
              "Generate report",
            ].map((t) => (
              <button key={t} onClick={() => ask(t)}>
                {t}
              </button>
            ))}
            <textarea
              maxLength={400}
              value={command}
              onChange={(e) => ask(e.target.value)}
            />
            <button
              className="primary"
              disabled={progress >= 0}
              onClick={() =>
                attempt(() =>
                  execute(command).catch((e) => {
                    answer("Command failed");
                    throw e;
                  }),
                )
              }
            >
              Execute locally
            </button>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Send only this text to your configured model for intent classification?",
                  )
                )
                  attempt(async () => {
                    const a = await api<{ verb: string; tokens: number }>(
                      "interpret",
                      { text: command },
                    );
                    await execute(a.verb);
                    notify(
                      "Intent: " +
                        a.verb +
                        " · Tokens: " +
                        (a.tokens ?? "unknown"),
                    );
                  });
              }}
            >
              Use configured model
            </button>
          </>
        );
      case 13:
        return result ? (
          <>
            <button onClick={() => window.print()}>Print / PDF</button>{" "}
            <button onClick={exportRun}>
              <Download size={14} /> JSON
            </button>
            {report}
          </>
        ) : (
          need
        );
      case 14:
        return (
          <>
            {stat("API", health ? "Online" : "Unavailable")}
            {stat("SQLite records", health?.database)}
            {stat("Database", fmt((health?.bytes || 0) / 1024) + " KiB")}
            {stat("Simulation socket", progress >= 0 ? "Active" : "Idle")}
            <label>
              Graphics
              <select value={quality} onChange={(e) => gpu(+e.target.value)}>
                <option value={0.75}>Low</option>
                <option value={1}>Medium</option>
                <option value={1.5}>High</option>
                <option value={2}>Ultra</option>
              </select>
            </label>
            <a href="/docs" target="_blank">
              API documentation
            </a>
          </>
        );
    }
  }
  return (
    <main>
      <header>
        <b className="logo">
          <Waves />
          FlashTwin
        </b>
        <select
          aria-label="Project"
          value={project}
          disabled={progress >= 0}
          onChange={(e) => {
            setProject(e.target.value);
            setCity(undefined);
            list([]);
            choose([]);
            setRun(undefined);
            select(undefined);
            seek(0);
            play(false);
            link("");
            forecast(undefined);
            answer("");
            edit(defaults);
            hide([]);
            show(0);
          }}
        >
          <option>Bellandur</option>
          <option>Demo</option>
        </select>
        <a href="/" onClick={e=>{e.preventDefault();location.hash="";location.reload()}} style={{color:"var(--cyan)"}}>Bengaluru atlas</a><span className="spacer" />
        <button onClick={() => show(8)}>
          <Wind size={16} />
          {weather ? weather.current.temperature_2m + " °C · model" : "Weather"}
        </button>
        <small>{health ? "● LOCAL" : "○ CHECKING"}</small>
        <button onClick={() => show(12)}>
          <Command size={16} /> Flash Assistant
        </button>
      </header>
      <nav>
        {icons.map((Icon, i) => (
          <button
            key={i}
            aria-label={tabs[i]}
            title={tabs[i]}
            className={tab === i ? "active" : ""}
            onClick={() => show(i)}
          >
            <Icon size={19} />
            <span>{tabs[i]}</span>
          </button>
        ))}
      </nav>
      <div className="stage">
        {city ? (
          <MapView
            demo={demo}
            qualityChange={gpu}
            city={city}
            hidden={hidden}
            quality={quality}
            frame={frame?.depth}
            route={tab === 10 ? journey?.points : undefined}
            mode={mode}
            select={(p) => {
              select(p);
              if (![5, 9, 10].includes(tab)) show(1);
            }}
          />
        ) : (
          <p>Loading study area…</p>
        )}
        <div className="badge">
          <small>
            {demo ? "SYNTHETIC DEMO" : "BELLANDUR / BLR"} &nbsp; · &nbsp;{" "}
            {tab === 5 ? "SUBSURFACE" : "3D VIEW"}
          </small>
          <div>
            {result ? "Simulated · " + result.s.name : "Urban digital twin"}
          </div>
        </div>
        <div className="credit">{source}</div>
        {frame && tab !== 5 && (
          <div className="legend">
            Simulated depth &nbsp; <i /> 0.5–10 &nbsp; <i /> 10–30 &nbsp; <i />{" "}
            &gt;30 cm
          </div>
        )}
        <button
          className="collapse"
          aria-label="Toggle panel"
          onClick={() => toggle(!open)}
        >
          {open ? <ChevronRight /> : <ChevronLeft />}
        </button>
      </div>
      {open && (
        <aside>
          <h1>{mode}</h1>
          {assistant && (
            <article onClick={() => answer("")}>{assistant} ×</article>
          )}
          {city && panel()}
        </aside>
      )}
      <footer>
        <div className="transport">
          <button
            aria-label="Back"
            onClick={() => seek(Math.max(0, index - 1))}
            disabled={!index}
          >
            <StepBack size={15} />
          </button>
          <button
            className="round"
            aria-label="Play"
            disabled={!result}
            onClick={() => {
              if (index === result!.frames.length - 1) seek(0);
              play(!playing);
            }}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button
            aria-label="Next"
            disabled={!result || index === result.frames.length - 1}
            onClick={() => seek(index + 1)}
          >
            <StepForward size={15} />
          </button>
          <select value={speed} onChange={(e) => rate(+e.target.value)}>
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </div>
        <div className="track">
          <small>
            {frame
              ? "SIMULATED · " +
                frame.minute +
                " / " +
                result!.s.duration +
                " MIN   ·   AREA ≥10 CM  " +
                pct(frame.extent / 1e6)
              : "SIMULATION TIMELINE   /   READY"}
          </small>
          <div className="bars">
            {result?.frames.map((f, i) => (
              <div
                key={i}
                style={{
                  height:
                    Math.max(
                      2,
                      (100 * f.volume) /
                        Math.max(1, ...result.frames.map((a) => a.volume)),
                    ) + "%",
                  background: i <= index ? "#36c6ed" : "#29465c",
                }}
              />
            ))}
          </div>
          <input
            aria-label="Timeline"
            type="range"
            min="0"
            max={(result?.frames.length || 1) - 1}
            disabled={!result}
            value={index}
            onChange={(e) => {
              play(false);
              seek(+e.target.value);
            }}
          />
        </div>
        <button onClick={() => show(2)}>
          <FlaskConical size={17} />
          {progress < 0 ? "Flood lab" : progress + "%"}
        </button>
      </footer>
      {message && (
        <button className="toast" onClick={() => notify("")}>
          {message} ×
        </button>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(location.hash==="#lab"?<App />:<Metro />);
