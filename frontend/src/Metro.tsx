import React, { useState as state, useEffect as effect, useRef } from "react";
import {
  Waves,
  Search,
  Layers,
  Database,
  CloudRain,
  LocateFixed,
  MapPin,
  Orbit,
} from "lucide-react";
import {
  atlas,
  json,
  distance,
  type XY,
  type Place,
  type Config,
  type Path,
  type Detail,
  type Result,
} from "./atlas";
import { status } from "./TilePanel";
import "./metro.css";
type Data = {
  cfg: Config;
  places: Place[];
  lines: Path[];
  dem: Int16Array;
  extra: Place[];
};
type Catalog = { bundled: string[]; cached: number[][]; possible: number };
const point = (r: Place): XY => [r[2], r[3]];
const norm = (q: string) => q.toLowerCase().replace(/[ ._-]/g, "");
export function Metro() {
  const node = useRef<HTMLDivElement>(null);
  const [view, set] = state<Awaited<ReturnType<typeof atlas>>>(),
    [data, init] = state<Data>(),
    [error, warn] = state(""),
    [loaded, ready] = state(false);
  const [focus, change] = state<Place>(),
    [q, query] = state(""),
    [panel, open] = state("Explore"),
    [flags, toggle] = state<string[]>(["Street detail"]),
    [zoom, near] = state<XY | null>(null),
    [detail, load] = state<Detail>(),
    [message, report] = state(""),
    [online, allow] = state(false),
    [quality, level] = state(1),
    [build, enable] = state(true),
    [count, total] = state(0),
    [poly, draw] = state<XY[]>([]),
    [drawing, pencil] = state(false),
    [catalog, stats] = state<Catalog>(),
    [retry, again] = state(0),
    [google, provider] = state(false);
  const [result, save] = state<Result>(),
    [rain, storm] = state(100),
    [width, domain] = state(64000),
    [grid, res] = state(32),
    [busy, wait] = state(false),
    [index, seek] = state(0),
    [metric, mode] = state("Depth"),
    [blockage, block] = state(10),
    [weather, forecast] = state("");
  const [saving, transfer] = state(false),
    [progress, notice] = state("");
  const stop = useRef(false);
  async function download() {
    if (
      !focus ||
      !confirm(
        "Fetch up to nine local detail tiles from OpenFreeMap? This shares your selected area.",
      )
    )
      return;
    stop.current = false;
    transfer(true);
    try {
      const cells: XY[] = await json(
        "/metro/neighbours?lon=" + focus[2] + "&lat=" + focus[3],
      );
      let i = 0;
      for (const [a, b] of cells) {
        if (stop.current) break;
        notice("Validating " + (i + 1) + " / " + cells.length);
        const res = await fetch(
          "/metro/detail?online=true&lon=" + a + "&lat=" + b,
        );
        if (!res.ok) throw Error((await res.json()).detail);
        await res.arrayBuffer();
        i++;
      }
      notice(
        (stop.current ? "Stopped · " : "Ready · ") +
          i +
          " / " +
          cells.length +
          " tiles checked",
      );
    } catch (e) {
      notice(String(e) + " · Retry to resume.");
    } finally {
      transfer(false);
      refresh();
      again((n) => n + 1);
    }
  }
  const active = useRef(false);
  active.current = drawing;
  const refresh = () =>
    json("/metro/catalog")
      .then(stats)
      .catch((e) => warn(String(e)));
  effect(() => {
    refresh();
    Promise.all([
      json("/atlas/config.json"),
      json("/atlas/places.json"),
      json("/atlas/lines.json"),
      fetch("/atlas/height.bin").then((r) => r.arrayBuffer()),
      json("/atlas/detailNames.json"),
    ])
      .then(([cfg, places, lines, b, extra]) =>
        init({ cfg, places, lines, dem: new Int16Array(b), extra }),
      )
      .catch((e) => warn(String(e)));
  }, []);
  effect(() => {
    if (!data) return;
    let stale = false,
      cleanup = () => {};
    ready(false);
    set(undefined);
    near(null);
    atlas(
      node.current!,
      data.cfg,
      data.places,
      data.lines,
      data.dem,
      (p) => {
        if (active.current) {
          draw((a) => [...a, point(p)]);
          return;
        }
        change(p);
        open("Explore");
      },
      near,
      (s) => {
        if (!stale) {
          warn(s);
          provider(false);
        }
      },
      () => {
        if (!stale) ready(true);
      },
      quality,
      google,
    )
      .then((a) => {
        if (stale) return a.destroy();
        cleanup = a.destroy;
        set(a);
        if (focus) a.fly(point(focus));
      })
      .catch(async (e) => {
        if (!stale) {
          warn(
            google
              ? (await status()).lastError || "Google stream unavailable"
              : String(e),
          );
          provider(false);
        }
      });
    return () => {
      stale = true;
      cleanup();
    };
  }, [data, quality, google]);
  const [x, y] = zoom || [0, 0];
  effect(() => {
    load(undefined);
    if (!zoom) {
      report("Zoom in for local vectors");
      return;
    }
    const control = new AbortController();
    report("Loading neighbourhood…");
    const id = setTimeout(
      () =>
        json("/metro/detail?lon=" + x + "&lat=" + y + "&online=" + online, {
          signal: control.signal,
        })
          .then((d) => {
            if (!control.signal.aborted) {
              load(d);
              report("Detail loaded");
              refresh();
            }
          })
          .catch((e) => {
            if (!control.signal.aborted) report(e.message);
          }),
      240,
    );
    return () => {
      clearTimeout(id);
      control.abort();
    };
  }, [x, y, online, retry]);
  effect(() => {
    if (view) total(view.models(detail?.paths || [], [x, y], build));
  }, [detail, view, build, x, y]);
  effect(() => {
    view?.draw(flags, detail?.paths || [], poly, result, index, metric);
  }, [view, flags, detail, poly, result, index, metric]);
  effect(() => {
    if (focus) view?.mark(point(focus));
    forecast("");
  }, [view, focus]);
  const go = (p: Place) => {
    change(p);
    query("");
    view?.fly(point(p));
    near(point(p));
    open("Explore");
  };
  const home = () => {
    change(undefined);
    near(null);
    view?.home();
    query("");
  };
  const matches = React.useMemo(() => {
    if (!data) return [];
    const coord = q.split(",").map(Number);
    if (
      coord.length === 2 &&
      coord[0] >= data.cfg.bounds[1] &&
      coord[0] <= data.cfg.bounds[3] &&
      coord[1] >= data.cfg.bounds[0] &&
      coord[1] <= data.cfg.bounds[2]
    )
      return [
        ["Coordinates", "Latitude, longitude", coord[1], coord[0], ""] as Place,
      ];
    if (!q.trim())
      return data.places
        .filter((r) => ["town", "suburb", "city"].includes(r[1]))
        .sort(
          (a, b) =>
            distance(point(a), data.cfg.center) -
            distance(point(b), data.cfg.center),
        )
        .slice(0, 6);
    const key = norm(q);
    return [...data.places, ...data.extra, ...(detail?.names || [])]
      .filter((r) => norm(r[0]).includes(key) || r[4]?.includes(q))
      .sort(
        (a, b) =>
          Number(!norm(a[0]).startsWith(key)) -
            Number(!norm(b[0]).startsWith(key)) || a[0].length - b[0].length,
      )
      .slice(0, 12);
  }, [data, q, detail]);
  async function run() {
    wait(true);
    warn("");
    try {
      const [lon, lat] = focus ? point(focus) : data!.cfg.center;
      const r = await json("/metro/storm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lon,
          lat,
          width,
          scenario: { rain, grid, blockage, minutes: 60, duration: 90 },
        }),
      });
      seek(60);
      save(r);
      mode("Depth");
      if (width === 64000) view?.home();
      else view?.fly([lon, lat], width * 1.6, -88);
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  async function conditions() {
    if (!focus) return;
    const p = focus;
    forecast("Fetching model estimates…");
    try {
      const url =
        "?latitude=" +
        p[3] +
        "&longitude=" +
        p[2] +
        "&timezone=Asia%2FKolkata&current=";
      const [a, b] = await Promise.allSettled([
        json(
          "https://api.open-meteo.com/v1/forecast" +
            url +
            "temperature_2m,relative_humidity_2m,rain,wind_speed_10m",
        ),
        json(
          "https://air-quality-api.open-meteo.com/v1/air-quality" +
            url +
            "pm2_5,pm10",
        ),
      ]);
      const t = a.status === "fulfilled" && a.value.current,
        u = b.status === "fulfilled" && b.value.current;
      forecast(
        p[0] +
          " · " +
          (t
            ? t.time +
              " IST · " +
              t.temperature_2m +
              " °C · RH " +
              t.relative_humidity_2m +
              "% · " +
              t.rain +
              " mm · wind " +
              t.wind_speed_10m +
              " km/h"
            : "Weather unavailable") +
          " · " +
          (u
            ? u.time +
              " IST · PM2.5 / PM10 " +
              u.pm2_5 +
              " / " +
              u.pm10 +
              " µg/m³"
            : "Air data unavailable"),
      );
    } catch {
      forecast("Service unavailable");
    }
  }
  const local = focus && view ? view.height(point(focus)) : null;
  const features = detail?.paths.filter((r) => r[0] === "building").length;
  const frame = result?.frames[index];
  return (
    <div className="atlas">
      <header>
        <b className="logo">
          <Waves /> FlashTwin
        </b>
        <span className="cityTag">{data?.cfg.name || "Bengaluru"}　/　IN</span>
        <div className="finder">
          <Search size={17} />
          <input
            placeholder="Search neighbourhoods, lakes, streets…"
            value={q}
            onChange={(e) => query(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) go(matches[0]);
              if (e.key === "Escape") query("");
            }}
          />
          {q && (
            <section>
              {matches.map((r, i) => (
                <button key={i} onClick={() => go(r)}>
                  {r[0]}
                  <small>{r[1]}</small>
                </button>
              ))}
              {!matches.length && <p>No indexed match</p>}
            </section>
          )}
        </div>
        <select
          aria-label="Graphics"
          value={quality}
          onChange={(e) => level(+e.target.value)}
        >
          <option value={0.75}>Low</option>
          <option value={1}>Medium</option>
          <option value={2}>Ultra</option>
        </select>
        <a
          href="/#lab"
          onClick={(e) => {
            e.preventDefault();
            location.hash = "lab";
            location.reload();
          }}
        >
          Bellandur lab ↗
        </a>
      </header>
      <div className="globe">
        <div ref={node} className="earth" />
        <div className="atlasHud">
          <small>
            {google
              ? "GOOGLE MAPS · DETAIL UNVERIFIED"
              : "SENTINEL-2　/　06 FEB 2025"}
          </small>
          <strong>{focus?.[0] || data?.cfg.name}</strong>
          <span>
            {focus
              ? focus[3].toFixed(5) + "° N　" + focus[2].toFixed(5) + "° E"
              : "64 × 64 km　·　Study area"}
          </span>
        </div>
        {!loaded && <div className="notice">Loading terrain…</div>}
        {error && (
          <button className="notice" onClick={() => warn("")}>
            {error} ×
          </button>
        )}
        <div className="mapActions">
          <button onClick={home}>
            <LocateFixed size={16} />
            City view
          </button>
          {focus && (
            <>
              <button onClick={() => view?.fly(point(focus), 1800, -89)}>
                Plan
              </button>
              <button onClick={() => view?.fly(point(focus), 540, -37)}>
                <Orbit size={16} />
                Drone
              </button>
            </>
          )}
          <button onClick={() => view?.fly(data!.cfg.center, 450000, -86)}>
            Regional
          </button>
        </div>
      </div>
      <div className="desk">
        <div className="tabs">
          {["Explore", "Layers", "Storm", "Data"].map((t, i) => {
            const I = [MapPin, Layers, CloudRain, Database][i];
            return (
              <button
                key={t}
                aria-pressed={t === panel}
                onClick={() => open(t)}
              >
                <I size={17} />
                {t}
              </button>
            );
          })}
        </div>
        {panel === "Explore" && (
          <>
            <small>GEOGRAPHIC INSPECTOR</small>
            <h2>{focus?.[0] || "Bengaluru"}</h2>
            {focus ? (
              <p>
                {focus[1]} · {local} m surface elevation (approx.)
                <br />
                {focus[4]}
              </p>
            ) : (
              <p>
                Metropolitan study area · Karnataka
                <br />
                Satellite terrain with on-demand local detail
              </p>
            )}
            <div className="stat">
              <span>
                {focus ? "Tile footprints" : "Place & ward entries"}
                <b>
                  {focus
                    ? features?.toLocaleString() || "—"
                    : data?.places.length.toLocaleString()}
                </b>
              </span>
              <span>
                {focus ? "3D estimates" : "Terrain area"}
                <b>{focus ? count : "4,096 km²"}</b>
              </span>
            </div>
            <p className="signal">{message}</p>
            <label>
              <input
                type="checkbox"
                checked={online}
                onChange={(e) => allow(e.target.checked)}
              />
              Fetch missing tiles online
            </label>
            <p>OpenFreeMap receives the viewed tile location when enabled.</p>
            {zoom && !detail && (
              <button onClick={() => again(retry + 1)}>Retry detail</button>
            )}
            {focus && (
              <>
                <button onClick={conditions}>Fetch weather & air model</button>
                <p>Open-Meteo · sends coordinates on request. {weather}</p>
              </>
            )}
            <small>
              {focus ? "NEARBY INDEXED PLACES" : "EXPLORE THE CITY"}
            </small>
            {(focus && data
              ? [...data.places, ...(detail?.names || [])]
                  .filter((p) => p[0] !== focus[0])
                  .sort(
                    (a, b) =>
                      distance(point(a), point(focus)) -
                      distance(point(b), point(focus)),
                  )
                  .slice(0, 6)
              : matches
            ).map((p, i) => (
              <button className="placeRow" key={i} onClick={() => go(p)}>
                {p[0]}
                <small>{p[1]}</small>
              </button>
            ))}
          </>
        )}
        {panel === "Layers" && (
          <>
            <small>MAP CONTENT</small>
            <h2>Layers</h2>
            <label>
              <input
                type="checkbox"
                checked={build && !google}
                disabled={google}
                onChange={() => enable(!build)}
              />
              Nearby reconstructed buildings
            </label>
            <p>
              Estimated heights · nearest{" "}
              {quality < 1 ? 180 : quality > 1 ? 1100 : 550} per focus tile.
              Simplified forms, satellite-derived colour.
            </p>
            {[
              "Street detail",
              "Roads",
              "Transit",
              "Lakes",
              "Channels",
              "Footprints",
              "Parks",
              "Elevation",
              "Slope",
              "Contours",
              "BBMP",
              "Wards",
            ].map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={flags.includes(k)}
                  onChange={() =>
                    toggle(
                      flags.includes(k)
                        ? flags.filter((a) => a !== k)
                        : [...flags, k],
                    )
                  }
                />
                {k}
                {["Wards", "BBMP"].includes(k) ? " · 2022" : ""}
              </label>
            ))}
            <p>
              Street widths and markings are estimates. Contours every 20 m.
              Slope tint is green to red at ~19% grade. Elevation tint ranges
              from blue (650 m) to yellow (1,080 m). Footprints and parks
              require local detail.
            </p>
            <button onClick={() => pencil(!drawing)}>
              {drawing ? "Finish outline" : "Draw study outline"}
            </button>
            <p>Click map vertices · visual only</p>
            {poly.length > 0 && (
              <button onClick={() => draw([])}>Clear outline</button>
            )}
          </>
        )}
        {panel === "Storm" && (
          <>
            <small>SIMULATED · UNVALIDATED</small>
            <h2>Rainfall experiment</h2>
            <p>
              60 min rain · 30 min recession. Closed boundary. Uniform drainage,
              no mapped pipe network.
            </p>
            <label>
              Width
              <select value={width} onChange={(e) => domain(+e.target.value)}>
                {[64000, 16000, 4000, 1000].map((a) => (
                  <option key={a} value={a}>
                    {a / 1000} km
                  </option>
                ))}
              </select>
            </label>
            <p>
              {width === 64000
                ? "Full study area"
                : focus?.[0] || "Study centre"}{" "}
              · {width / grid} m cells
            </p>
            <label>
              Grid
              <select value={grid} onChange={(e) => res(+e.target.value)}>
                <option>16</option>
                <option>32</option>
              </select>
            </label>
            <label>
              Rain · {rain} mm/h
              <input
                type="range"
                min="0"
                max="300"
                value={rain}
                onChange={(e) => storm(+e.target.value)}
              />
            </label>
            <label>
              Blocked · {blockage}%
              <input
                type="range"
                value={blockage}
                onChange={(e) => block(+e.target.value)}
              />
            </label>
            <button className="runStorm" disabled={busy} onClick={run}>
              {busy ? "Computing…" : "Run simulation"}
            </button>
            {result && frame && (
              <>
                <h3>Last run · {frame.minute} min</h3>
                <select value={metric} onChange={(e) => mode(e.target.value)}>
                  {["Depth", "Peak", "Arrival", "Duration", "Speed"].map(
                    (m) => (
                      <option key={m}>{m}</option>
                    ),
                  )}
                </select>
                <input
                  aria-label="Time"
                  style={{ width: "100%" }}
                  type="range"
                  min={0}
                  max={90}
                  value={index}
                  onChange={(e) => {
                    seek(+e.target.value);
                    mode("Depth");
                  }}
                />
                <p>
                  {["Peak", "Depth"].includes(metric)
                    ? "Cyan ≥5 mm · blue >10 cm · violet >30 cm"
                    : metric === "Speed"
                      ? "Peak outgoing face speed · blue 0 to red ≥1 m/s. Arrows show peak transfer direction."
                      : "10 cm threshold · red 0 to blue ≥81 min"}
                </p>
                <p>
                  At {index} min · maximum {frame.maximum.toFixed(3)} m · ≥10 cm{" "}
                  {(frame.extent / 1e6).toFixed(3)} km²
                  <br />
                  Balance residual {result.balance.residual.toExponential(2)} m³
                </p>
                <button
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(
                      new Blob([JSON.stringify(result)], {
                        type: "application/json",
                      }),
                    );
                    a.download = "FlashTwin-storm.json";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  }}
                >
                  Export run
                </button>
                <button onClick={() => save(undefined)}>Clear result</button>
              </>
            )}
          </>
        )}
        {panel === "Data" && (
          <>
            <small>DATA QUALITY</small>
            <h2>Coverage</h2>
            <h3>Satellite & elevation</h3>
            <p>
              341 local 3D tiles · five levels. Sentinel-2B, 10 m original,
              ~10–160 m display, 6 Feb 2025. GLO-30 surface, ~30 m. Small
              imagery gaps possible. No street survey.
            </p>
            <h3>OpenFreeMap · Dec 2026</h3>
            <p>
              {data?.extra.length.toLocaleString()} local detail labels.
              Generalised roads and water. OSM / ODbL. Full footprint
              completeness unknown.
            </p>
            <p>
              {catalog?.bundled.length} included + {catalog?.cached.length}{" "}
              downloaded of {catalog?.possible} intersecting detail tiles.{" "}
              {catalog &&
                (
                  catalog.cached.reduce((a, b) => a + b[3], 0) / 1048576
                ).toFixed(2)}{" "}
              MB downloaded.
            </p>
            {saving ? (
              <button
                onClick={() => {
                  stop.current = true;
                  notice("Stopping after current tile…");
                }}
              >
                Stop after current tile
              </button>
            ) : focus ? (
              <button onClick={download}>Save area · {focus[0]}</button>
            ) : (
              <p>
                Select a location to save its surrounding tiles for offline use.
              </p>
            )}
            <p>{progress}</p>
            <button
              disabled={saving}
              onClick={async () => {
                if (confirm("Remove downloaded detail tiles?")) {
                  await json("/metro/clear", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: "{}",
                  });
                  allow(false);
                  load(undefined);
                  refresh();
                }
              }}
            >
              Clear downloaded tiles
            </button>
            <p>
              BBMP · 243 historical wards · DataMeet / KSRSAC 2022, CC BY-SA 2.5
              IN. No current metro jurisdiction asserted.
            </p>
            <h3>Photogrammetry</h3>
            <p>
              Coverage unknown. Configure a key inside Bellandur lab → Google
              Maps. Streamed access may incur charges and shares locations.
            </p>
            <button
              onClick={async () => {
                if (google) return provider(false);
                if (!(await status()).configured)
                  return warn("Configure a Google key in Bellandur lab first.");
                if (
                  confirm(
                    "Stream Google 3D Tiles? Billable requests share viewed areas.",
                  )
                )
                  provider(true);
              }}
            >
              {google ? "Restore satellite" : "Connect Google Maps"}
            </button>
          </>
        )}
      </div>
      <footer>
        <span>
          {google
            ? "Google Maps"
            : "Modified Copernicus Sentinel data 2025 · DEM GLO-30"}
        </span>
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
        <span>OpenFreeMap · OpenMapTiles</span>
        <span>DataMeet · CC BY-SA IN</span>
        {result && <b>SIMULATION · {metric}</b>}
      </footer>
    </div>
  );
}
