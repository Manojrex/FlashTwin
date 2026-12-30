import { TilePanel, emptyCounts } from "./TilePanel";
import React, { useEffect, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { build, type Style } from "./urban";
import { materials } from "./materials";
import { tint } from "./coords";
import { sources, best, type Provider, type Config } from "./providers";
import { Geo } from "./Geo";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
export type Obj = {
  pts: number[][];
  kind: string;
  h: number;
  props: Record<string, unknown>;
  source: string | number;
};
export type City = {
  terrain?: { id: string; source: string; datum: string };
  objects: Obj[];
  z: number[][];
  lat: number;
  lon: number;
};
export type Pick = { id: number; x: number; y: number; z: number };
export type View = {
  city: City;
  hidden: string[];
  frame?: number[];
  route?: number[][];
  mode: string;
  quality: number;
  select: (p: Pick) => void;
};
type SceneView = View & {
  style: Style;
  surface?: number[][];
  aerial: boolean;
  view: string;
  fail: (s: string) => void;
};
function Studio(v: SceneView) {
  const motion = useRef((m: string) => {});
  const opt = v.style;
  const host = useRef<HTMLDivElement>(null),
    sync = useRef<(v: View) => void>(() => {});
  useEffect(() => {
    const el = host.current!,
      z = v.surface || v.city.z;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: opt.aa,
        preserveDrawingBuffer: true,
      });
    } catch {
      el.textContent =
        "WebGL 2 unavailable. Enable hardware acceleration or use the numeric panels.";
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(44, 1, 0.3, opt.distance),
      canvas = renderer.domElement;
    el.append(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.maxPolarAngle = 1.565;
    controls.minDistance = 1;
    controls.maxDistance = opt.distance * 0.83;
    const night = opt.night;
    const low = Math.min(...z.map((row) => Math.min(...row))),
      N = z.length,
      clamp = (i: number) => Math.max(0, Math.min(N - 1, i));
    let raf = 0,
      alive = true,
      ready = false;
    let pending = 0;
    const draw = () => {
      if (alive && ready && !pending)
        pending = requestAnimationFrame(() => {
          pending = 0;
          if (!alive) return;
          if (raf && renderer.getPixelRatio() > 1) renderer.setPixelRatio(1);
          renderer.render(scene, camera);
        });
    };
    controls.addEventListener("change", draw);
    const target = new T.Vector3(0, 16, 0);
    camera.position.set(213, 432, 493);
    controls.target.copy(target);
    const sky = night ? 0x101e36 : 0x93aebb;
    scene.background = new T.Color(sky);
    if (opt.haze) scene.fog = new T.FogExp2(sky, night ? 0.00078 : 0.0003);
    renderer.toneMapping = opt.tone ? T.ACESFilmicToneMapping : T.NoToneMapping;
    renderer.toneMappingExposure = night ? 0.86 : 0.85;
    const light = new T.DirectionalLight(
      night ? 0xa0b7ff : 0xffe6c4,
      night ? 0.4 : 2.75,
    );
    light.position.set(-490, 680, 360);
    if (opt.shadow) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFShadowMap;
      light.castShadow = true;
      light.shadow.mapSize.set(opt.shadow, opt.shadow);
      Object.assign(light.shadow.camera, {
        left: -740,
        right: 740,
        bottom: -740,
        top: 740,
        near: 2,
        far: 1850,
      });
      light.shadow.normalBias = 0.36;
      light.shadow.bias = -0.00012;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
    }
    scene.add(
      light,
      new T.HemisphereLight(0xe5f2ff, 0xab9379, night ? 0.32 : 1.05),
    );
    let env: T.WebGLRenderTarget | undefined;
    if (opt.shine) {
      const generator = new T.PMREMGenerator(renderer),
        room = new RoomEnvironment();
      env = generator.fromScene(room, 0.05);
      scene.environment = env.texture;
      scene.environmentIntensity = opt.shine * (night ? 0.14 : 0.42);
      generator.dispose();
      room.dispose();
    }
    const mat = materials(opt.size, night, opt.ao, opt.shine);
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (
        ready &&
        renderer.getPixelRatio() !== Math.min(devicePixelRatio, v.quality)
      ) {
        renderer.setPixelRatio(Math.min(devicePixelRatio, v.quality));
        draw();
      }
    };
    controls.addEventListener("start", stop);
    motion.current = (m) => {
      if (m === "Street") canvas.focus();
      stop();
      const src = camera.position.clone(),
        look = controls.target.clone(),
        time = performance.now();
      const dest =
        m === "Inspect" && marker.visible
          ? marker.position.clone()
          : m === "Street"
            ? new T.Vector3(0, elevation(0, 0) + 2, 0)
            : target.clone();
      if (m === "Street") {
        const street = v.city.objects.find(
          (o) =>
            o.kind === "road" &&
            o.pts.length > 1 &&
            Math.hypot(...o.pts[0]) < 125,
        );
        if (street) {
          const [[x, z], [a, b]] = street.pts;
          const d = Math.hypot(a - x, b - z) || 1;
          dest.set(
            x + (2 * (a - x)) / d,
            elevation(x, z) + 1.8,
            z + (2 * (b - z)) / d,
          );
        }
      }
      const end =
        m === "Plan"
          ? new T.Vector3(0, 1340, 1)
          : m === "Inspect"
            ? dest.clone().add(new T.Vector3(26, 25, 28))
            : m === "Street"
              ? dest.clone().add(new T.Vector3(0, 0.08, 1.8))
              : new T.Vector3(213, 432, 493);
      const animate = (t: number) => {
        const u = Math.min(1, (t - time) / (m === "Flyover" ? 19000 : 850)),
          a = u * u * (3 - 2 * u);
        if (m === "Flyover") {
          end.set(
            530 * Math.sin(u * 6.283),
            310 + 100 * Math.cos(u * 6.283),
            530 * Math.cos(u * 6.283),
          );
        }
        camera.position.lerpVectors(
          src,
          end,
          m === "Flyover" ? Math.min(1, u * 10) : a,
        );
        controls.target.lerpVectors(
          look,
          dest,
          m === "Flyover" ? Math.min(1, u * 10) : a,
        );
        controls.update();
        if (u < 1) raf = requestAnimationFrame(animate);
        else stop();
      };
      raf = requestAnimationFrame(animate);
    };
    function elevation(x: number, y: number) {
      const a = (x + 500) * (N / 1000) - 0.5,
        b = (y + 500) * (N / 1000) - 0.5,
        i = Math.floor(a),
        j = Math.floor(b);
      const row = (r: number) =>
        T.MathUtils.lerp(
          z[clamp(r)][clamp(i)],
          z[clamp(r)][clamp(i + 1)],
          a - i,
        );
      return T.MathUtils.lerp(row(j), row(j + 1), b - j) - low;
    }
    const terrain = new T.PlaneGeometry(
        1000,
        1000,
        opt.terrain,
        opt.terrain,
      ).rotateX(-Math.PI / 2),
      pos = terrain.attributes.position;
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const h = elevation(pos.getX(i), pos.getZ(i));
      pos.setY(i, h);
      const col =
        v.view === "Terrain"
          ? new T.Color(0x438267).lerp(
              new T.Color(0xe8d2a0),
              Math.min(1, h / 35),
            )
          : new T.Color(0xffffff);
      colors.push(col.r, col.g, col.b);
    }
    terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    terrain.computeVertexNormals();
    const ground = new T.Mesh(terrain, mat.ground);
    ground.receiveShadow = true;
    ground.name = "surface";
    const baseMap = mat.ground.map;
    if (v.view === "Terrain") mat.ground.map = null;
    if (v.aerial)
      new T.TextureLoader().load(
        "/local-scene/aerial.webp",
        (t) => {
          if (!alive) {
            t.dispose();
            return;
          }
          t.colorSpace = T.SRGBColorSpace;
          t.anisotropy = 4;
          mat.ground.map = t;
          mat.ground.normalMap = null;
          mat.ground.needsUpdate = true;
          draw();
        },
        undefined,
        () => v.fail("Aerial texture unavailable"),
      );
    scene.add(ground);
    const { layers, ids } = build(v.city, elevation, opt, mat);

    Object.values(layers).forEach((g) => scene.add(g));
    controls.update();
    const marker = new T.Mesh(
      new T.SphereGeometry(1.8),
      new T.MeshBasicMaterial({ color: 0xffb451, depthTest: false }),
    );
    marker.visible = false;
    marker.renderOrder = 8;
    scene.add(marker);
    const wetGeo = terrain.clone().toNonIndexed();
    const water = new T.Mesh(
      wetGeo,
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        vertexColors: true,
      }),
    );
    scene.add(water);
    const wp = wetGeo.attributes.position,
      wc = wetGeo.attributes.color;
    const indices = new T.BufferAttribute(new Uint32Array(wp.count), 1);
    wetGeo.setIndex(indices);
    const original = wp.array.slice();
    let initialized = false,
      lastUnder = false,
      lastHidden: string[] = [];
    const line = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffcf50, depthTest: false }),
    );
    line.renderOrder = 9;
    scene.add(line);
    let state: View = v;
    sync.current = (next) => {
      const changed =
        !initialized ||
        state.frame !== next.frame ||
        state.route !== next.route ||
        state.mode !== next.mode ||
        state.hidden !== next.hidden ||
        state.quality !== next.quality;
      state = next;
      if (!changed) return;
      initialized = true;
      line.visible = !!next.route;
      if (next.route) {
        line.geometry.dispose();
        line.geometry = new T.BufferGeometry().setFromPoints(
          next.route.map(([x, y]) => new T.Vector3(x, elevation(x, y) + 1, y)),
        );
      }
      const pixel = Math.min(devicePixelRatio, next.quality);
      if (renderer.getPixelRatio() !== pixel) renderer.setPixelRatio(pixel);
      const under = next.mode === "Subsurface";
      ground.material.transparent = under;
      ground.material.opacity = under ? 0.16 : 1;
      ground.material.depthWrite = !under;
      for (const [k, m] of Object.entries(layers))
        m.visible =
          !next.hidden.includes(k) &&
          (v.view !== "Terrain" || k === "water" || k === "channel") &&
          (v.view !== "Satellite" || k === "drain") &&
          (!under || ["drain", "channel"].includes(k));
      if (!initialized || under !== lastUnder || lastHidden !== next.hidden)
        renderer.shadowMap.needsUpdate = true;
      lastUnder = under;
      lastHidden = next.hidden;
      const frame = next.frame || [],
        n = Math.sqrt(frame.length);
      let count = 0;
      if (!under && n)
        for (let j = 0; j < wp.count; j += 3) {
          let x = 0,
            y = 0;
          for (let i = j; i < j + 3; i++) {
            x += wp.getX(i);
            y += wp.getZ(i);
          }
          const depth =
            frame[
              Math.floor(((y / 3 + 500) * n) / 1000) * n +
                Math.floor(((x / 3 + 500) * n) / 1000)
            ];
          if (depth < 0.005) continue;
          const color = new T.Color(tint(depth));
          for (let i = j; i < j + 3; i++) {
            indices.setX(count++, i);
            wp.setY(i, original[i * 3 + 1] + 0.5 + depth);
            wc.setXYZ(i, color.r, color.g, color.b);
          }
        }
      wetGeo.setDrawRange(0, count);
      indices.needsUpdate = wc.needsUpdate = wp.needsUpdate = true;
      draw();
    };
    sync.current(v);
    let start = [0, 0];
    canvas.onpointerdown = (e) => (start = [e.clientX, e.clientY]);
    canvas.onclick = (e) => {
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return;
      const r = new T.Raycaster();
      r.setFromCamera(
        new T.Vector2(
          (e.offsetX / el.clientWidth) * 2 - 1,
          1 - (e.offsetY / el.clientHeight) * 2,
        ),
        camera,
      );
      const hit = r.intersectObjects(
        [
          ...Object.values(layers)
            .filter((m) => m.visible)
            .flatMap((m) => m.children),
          ...(state.mode === "Subsurface" ? [] : [ground]),
        ],
        false,
      )[0];
      if (!hit) return;
      const { x, z: y } = hit.point;
      if (Math.max(Math.abs(x), Math.abs(y)) > 500) return;
      marker.position.copy(hit.point);
      marker.visible = true;
      state.select({
        id: ids[hit.object.name]?.[hit.faceIndex!] ?? -1,
        x,
        y,
        z: elevation(x, y) + low,
      });
      draw();
    };
    canvas.tabIndex = 0;
    canvas.onkeydown = (e) => {
      if (!["w", "a", "s", "d"].includes(e.key.toLowerCase())) return;
      stop();
      const d = camera.getWorldDirection(new T.Vector3());
      d.y = 0;
      d.normalize();
      if (/[ad]/i.test(e.key)) d.cross(camera.up);
      d.multiplyScalar((/[as]/i.test(e.key) ? -1 : 1) * (e.shiftKey ? 8 : 1.6));
      const dest = camera.position.clone().add(d);
      if (Math.max(Math.abs(dest.x), Math.abs(dest.z)) > 500) return;
      d.y = elevation(dest.x, dest.z) + 1.8 - camera.position.y;
      camera.position.add(d);
      controls.target.add(d);
      controls.update();
    };
    const resize = new ResizeObserver(() => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      ready = true;
      draw();
    });
    resize.observe(el);
    el.querySelectorAll<HTMLButtonElement>(".tools button").forEach(
      (b, i) =>
        (b.onclick = () => {
          if (i < 5) motion.current(b.textContent || "Orbit");
          else {
            const a = document.createElement("a");
            a.href = canvas.toDataURL();
            a.download = "FlashTwin.png";
            a.click();
          }
          draw();
        }),
    );
    return () => {
      alive = false;
      stop();
      cancelAnimationFrame(pending);
      light.shadow.dispose();
      env?.dispose();
      baseMap?.dispose();
      for (const material of [
        ...mat.walls,
        mat.water,
        mat.ground,
        mat.roof,
        mat.road,
      ]) {
        material.map?.dispose();
        material.normalMap?.dispose();
        material.roughnessMap?.dispose();
        material.dispose();
      }
      resize.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line) {
          if (o instanceof T.InstancedMesh) o.dispose();
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [v.city, v.style, v.view, v.surface, v.aerial]);
  useEffect(() => sync.current(v), [v]);
  return (
    <div className="map" ref={host}>
      <div className="tools">
        <button>Orbit</button>
        <button>Plan</button>
        <button>Street</button>
        <button>Inspect</button>
        <button>Flyover</button>
        <button>Capture</button>
      </div>
    </div>
  );
}

function preset(i: number): Style {
  return {
    detail: [0, 1, 1, 2][i],
    size: [128, 256, 512, 512][i],
    terrain: [64, 96, 128, 192][i],
    shadow: [0, 1024, 2048, 4096][i],
    trees: [0.15, 0.6, 0.85, 1][i],
    shine: [0, 0.45, 0.8, 1][i],
    ao: i > 0,
    aa: i > 0,
    distance: [2300, 3200, 4200, 6000][i],
    tile: [32, 20, 12, 8][i],
    haze: true,
    tone: true,
    night: false,
  };
}
export function MapView(
  v: View & { demo: boolean; qualityChange: (q: number) => void },
) {
  const [cfg, set] = React.useState<Config>(),
    [view, mode] = React.useState("Auto"),
    [error, msg] = React.useState(""),
    [settings, panel] = React.useState(false);
  const [surface, grid] = React.useState<number[][]>(),
    [style, change] = React.useState(() =>
      preset([0.75, 1, 1.5, 2].indexOf(v.quality)),
    );
  const [credit, source] = React.useState("");
  const [failed, exclude] = React.useState<string[]>([]);
  const consent = sessionStorage.getItem("google-tiles") === "yes";
  const under = v.mode === "Subsurface";
  const locked = under || v.demo || v.mode === "Incidents";
  const selected = view === "Auto" && cfg ? best(cfg, consent, failed) : view;
  const active = locked ? "Architecture" : selected;
  const streamed = active in sources;
  const fail = (s: string) => {
    msg(s);
    if (active === "Photorealistic") {
      inspect(true);
      sessionStorage.removeItem("google-tiles");
    }
    exclude((old) => [...old, active]);
    mode("Auto");
  };
  useEffect(() => {
    fetch("/visual")
      .then((r) => r.json())
      .then((c: Config) => {
        set(c);
        if (c.surface)
          fetch("/local-scene/surface.json")
            .then((r) => r.json())
            .then((a) => {
              if (
                !Array.isArray(a) ||
                a.length !== 257 ||
                !a.every(
                  (row) =>
                    Array.isArray(row) &&
                    row.length === 257 &&
                    row.every(Number.isFinite),
                )
              )
                throw Error();
              grid(a);
            })
            .catch(() =>
              msg("Invalid display terrain. Using simulation grid."),
            );
        if (c.aerial || c.surface)
          Promise.all(
            ["aerial", "surface"]
              .filter((k) => c[k as keyof Config])
              .map((k) =>
                fetch("/local-scene/" + k + "-source.txt").then((r) =>
                  r.ok ? r.text() : "Source metadata missing",
                ),
              ),
          ).then((a) => source(a.join(" · ")));
      })
      .catch(() => {
        mode("Architecture");
        msg("Local settings unavailable. Using estimated geometry.");
      });
  }, []);
  useEffect(() => {
    mode("Auto");
    msg("");
    exclude([]);
  }, [v.demo]);
  const [diagnostics, inspect] = React.useState(false),
    [counts, count] = React.useState(emptyCounts),
    [attempt, retry] = React.useState(0);
  const run = (configured: boolean) => {
    set((c) => (c ? { ...c, google: configured } : c));
    if (configured) sessionStorage.setItem("google-tiles", "yes");
    else sessionStorage.removeItem("google-tiles");
    msg("");
    exclude([]);
    count(emptyCounts);
    retry((n) => n + 1);
    mode("Photorealistic");
  };
  const prior = useRef(v.quality);
  useEffect(() => {
    if (prior.current !== v.quality) {
      prior.current = v.quality;
      change(preset([0.75, 1, 1.5, 2].indexOf(v.quality)));
    }
  }, [v.quality]);
  const opts = React.useMemo(
    () => ({ ...style, night: active === "Night" }),
    [style, active],
  );
  function choose(m: string) {
    msg("");
    exclude([]);
    if (m === "Photorealistic") {
      panel(false);
      inspect(true);
    }
    if (m === "Photorealistic" && !cfg?.google)
      return msg(
        "Enter your key in the Google Maps panel or test without credentials.",
      );
    if (m === "Local tiles" && !cfg?.local)
      return msg(
        "Place a georeferenced tileset in scene/tileset.json and restart.",
      );
    if (m === "Satellite" && !cfg?.aerial)
      return msg("Import licensed RGB imagery using prepare_surface.py first.");
    if (m === "Regional satellite" && !cfg?.region)
      return msg("Regional tiles disabled or missing.");
    if (m in sources && !cfg?.engine)
      return fail("Run npm ci inside frontend to install Cesium.");
    if (
      m === "Photorealistic" &&
      !consent &&
      !confirm(
        "Stream Google Maps 3D Tiles? This shares viewed locations and may incur charges.",
      )
    )
      return;
    if (m === "Photorealistic") sessionStorage.setItem("google-tiles", "yes");
    mode(m);
  }
  const range = (
    k: keyof Style,
    label: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <label>
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number(style[k])}
        onChange={(e) => change({ ...style, [k]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <>
      {!cfg && active === "Auto" ? (
        <p>Checking geographic sources…</p>
      ) : streamed ? (
        <Geo
          {...v}
          key={active + attempt}
          configured={!!cfg?.google}
          onCounts={count}
          anchor={cfg?.anchor}
          provider={active as Provider}
          detail={style.tile}
          fail={fail}
        />
      ) : (
        <Studio
          {...v}
          style={opts}
          view={active}
          surface={v.demo || v.city.terrain ? undefined : surface}
          aerial={
            !failed.includes("Satellite") &&
            !!cfg?.aerial &&
            !v.demo &&
            active !== "Terrain"
          }
          fail={fail}
        />
      )}
      <div className="visual">
        {!under && !v.demo && v.mode !== "Incidents" && (
          <select
            aria-label="Scene"
            value={view}
            onChange={(e) => choose(e.target.value)}
          >
            {[
              "Auto",
              ...Object.keys(sources),
              "Architecture",
              "Terrain",
              "Satellite",
              "Night",
            ].map((k) => (
              <option key={k} value={k}>
                {k === "Photorealistic"
                  ? "Photorealistic 3D"
                  : k === "Regional satellite"
                    ? "Satellite imagery"
                    : k === "Satellite"
                      ? "Imported aerial"
                      : k === "Architecture"
                        ? "Procedural fallback"
                        : k}
              </option>
            ))}
          </select>
        )}
        {!locked && (
          <button
            onClick={() => {
              panel(false);
              inspect(!diagnostics);
            }}
          >
            Google Maps
          </button>
        )}
        {diagnostics && !locked && (
          <TilePanel
            active={active}
            counts={counts}
            run={run}
            clear={(has) => {
              sessionStorage.removeItem("google-tiles");
              set((c) => (c ? { ...c, google: has } : c));
              mode("Auto");
              count(emptyCounts);
            }}
          />
        )}
        <button
          onClick={() => {
            inspect(false);
            panel(!settings);
          }}
        >
          Quality
        </button>
        {settings && (
          <section>
            <label>
              Graphics
              <select
                value={v.quality}
                onChange={(e) => v.qualityChange(Number(e.target.value))}
              >
                {["Low", "Medium", "High", "Ultra"].map((k, i) => (
                  <option key={k} value={[0.75, 1, 1.5, 2][i]}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            {!cfg && active === "Auto" ? (
              <p>Checking geographic sources…</p>
            ) : streamed ? (
              range("tile", "Tile error · px", 4, 36, 1)
            ) : (
              <>
                {range("detail", "Building detail", 0, 2, 1)}
                {range("terrain", "Terrain mesh", 32, 192, 32)}
                {range("trees", "Vegetation", 0, 1, 0.05)}
                {range("shine", "Reflection", 0, 1, 0.1)}
                {range("distance", "Far clip · m", 1800, 6500, 100)}
                {(["size", "shadow"] as const).map((k) => (
                  <label key={k}>
                    {k === "size" ? "Texture px" : "Shadow px"}
                    <select
                      value={style[k]}
                      onChange={(e) =>
                        change({ ...style, [k]: +e.target.value })
                      }
                    >
                      {(k === "size"
                        ? [128, 256, 512]
                        : [0, 1024, 2048, 4096]
                      ).map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {(["ao", "aa", "haze", "tone"] as const).map((k, i) => (
                  <label key={k}>
                    {
                      [
                        "Facade occlusion",
                        "Anti-aliasing",
                        "Atmosphere",
                        "Tone mapping",
                      ][i]
                    }
                    <input
                      type="checkbox"
                      checked={style[k]}
                      onChange={() => change({ ...style, [k]: !style[k] })}
                    />
                  </label>
                ))}
              </>
            )}
          </section>
        )}
      </div>
      <div className="origin">
        {streamed
          ? active === "Local tiles"
            ? (cfg?.survey
                ? "Photogrammetry · user declared"
                : "Imported 3D model") +
              " · " +
              cfg?.localCredit
            : sources[active as Provider].label
          : v.demo
            ? "Synthetic"
            : active === "Terrain"
              ? "Surface elevation"
              : active === "Satellite"
                ? "Imported imagery"
                : "Estimated architecture & vegetation"}{" "}
        {!streamed && !v.demo && credit}
        {!locked && active === "Regional satellite" && (
          <>
            <br />
            No active photogrammetry · 6 Feb 2025
            <br />
            Modified Copernicus Sentinel data (2025) · DEM GLO-30
          </>
        )}
        {streamed && v.frame && (
          <>
            <br />
            Simulated depth · 1 km²
          </>
        )}
        {active === "Architecture" && !v.demo && (
          <>
            <br />
            Procedural illustration · no survey mesh
          </>
        )}
      </div>
      {error && (!diagnostics || !error.includes("HTTP")) && (
        <button className="visualError" onClick={() => msg("")}>
          {error} ×
        </button>
      )}
    </>
  );
}
