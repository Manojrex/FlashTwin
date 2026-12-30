import { status, emptyCounts, type Counts } from "./TilePanel";
import React, { useEffect, useRef } from "react";
import { sources, budget, type Provider } from "./providers";
import type { View } from "./Map";
import { geo, local, tint } from "./coords";
type Lib = typeof import("cesium");
declare global {
  interface Window {
    Cesium: Lib;
    CESIUM_BASE_URL: string;
  }
}
let loaded: Promise<Lib> | undefined;
export function engine() {
  if (!loaded)
    loaded = new Promise<Lib>((resolve, reject) => {
      window.CESIUM_BASE_URL = "/cesium/";
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/cesium/Widgets/widgets.css";
      document.head.append(css);
      const s = document.createElement("script");
      s.src = "/cesium/Cesium.js";
      s.onload = () => resolve(window.Cesium);
      s.onerror = () => {
        loaded = undefined;
        reject(Error("Install frontend dependencies"));
      };
      document.head.append(s);
    });
  return loaded;
}
export function Geo(
  v: View & {
    anchor?: [number, number, number];
    provider: Provider;
    fail: (s: string) => void;
    detail: number;
    configured: boolean;
    onCounts: (c: Counts) => void;
  },
) {
  const el = useRef<HTMLDivElement>(null),
    current = useRef(v),
    update = useRef(() => {}),
    move = useRef((m: string) => {});
  current.current = v;
  const regional = v.provider === "Regional satellite";
  const [loading, wait] = React.useState(true);
  const [detail, ready] = React.useState(false);
  const [gis, setGis] = React.useState(false);
  const gisRef = useRef(false);
  gisRef.current = gis;
  useEffect(() => {
    if (v.hidden.length) setGis(true);
  }, [v.hidden]);
  const [boundary, outline] = React.useState(true);
  const boundaryRef = useRef(true);
  boundaryRef.current = boundary;
  useEffect(() => {
    let stopped = false,
      viewer: import("cesium").Viewer | undefined,
      timer = 0;
    const google = v.provider === "Photorealistic";
    let reporting = 0;
    let counts = { ...emptyCounts };
    async function failure(message: string) {
      if (google) {
        try {
          message = (await status()).lastError || message;
        } catch {}
        if (!stopped) v.onCounts({ ...counts });
      }
      if (!stopped) v.fail(message);
    }
    async function init() {
      wait(true);
      ready(false);
      const C = await engine();
      if (stopped) return;

      const w = new C.Viewer(el.current!, {
        baseLayer: false,
        baseLayerPicker: false,
        globe: false,
        skyBox: false,
        skyAtmosphere: false,
        shadows: !regional && v.quality >= 1.5,
        contextOptions: { webgl: { antialias: v.quality >= 1 } },
        geocoder: false,
        homeButton: false,
        navigationHelpButton: false,
        sceneModePicker: false,
        animation: false,
        timeline: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        scene3DOnly: true,
      });
      viewer = w;
      const limits = budget(v.quality);
      w.resolutionScale = limits.scale;
      w.scene.backgroundColor = C.Color.fromCssColorString("#afc4d1");
      w.scene.postProcessStages.fxaa.enabled = v.quality >= 1;
      w.scene.highDynamicRange = v.quality >= 1.5;
      w.scene.fog.enabled = true;
      w.scene.shadowMap.size = v.quality === 2 ? 2048 : 1024;
      w.scene.shadowMap.softShadows = true;
      w.scene.sun && (w.scene.sun.show = false);
      w.scene.moon && (w.scene.moon.show = false);
      w.scene.light = new C.DirectionalLight({
        direction: new C.Cartesian3(-0.6, -0.7, -0.45),
        intensity: regional ? 1.25 : 1.5,
      });
      w.scene.renderError.addEventListener(() => {
        if (!stopped) v.fail("GPU rendering failed. Switching sources.");
      });
      w.scene.screenSpaceCameraController.minimumZoomDistance = 1.8;
      w.scene.screenSpaceCameraController.inertiaZoom = 0.72;
      w.scene.screenSpaceCameraController.inertiaSpin = 0.82;
      const { city } = v;
      const anchor =
        v.provider === "Local tiles" && v.anchor
          ? C.Cartesian3.fromDegrees(...v.anchor)
          : C.Cartesian3.fromDegrees(city.lon, city.lat, regional ? 882 : 830);
      let focus = anchor;
      move.current = (m) => {
        const wide = m === "Region" || (regional && m === "init");
        const range =
          m === "Globe"
            ? 14000000
            : wide
              ? 4930
              : m === "Plan"
                ? 1770
                : m === "Drone"
                  ? 470
                  : m === "Street"
                    ? 24
                    : regional
                      ? 1740
                      : 1280;
        const pitch =
          m === "Plan"
            ? -Math.PI / 2
            : wide
              ? -1.19
              : m === "Drone"
                ? -0.53
                : m === "Street"
                  ? -0.19
                  : -0.85;
        const target = ["Drone", "Street"].includes(m) ? focus : anchor;
        w.camera.flyToBoundingSphere(new C.BoundingSphere(target, 1), {
          duration: m === "init" && !google ? 0 : 1.65,
          offset: new C.HeadingPitchRange(0, pitch, range),
        });
      };
      if (google)
        w.camera.setView({
          destination: C.Cartesian3.fromDegrees(city.lon, city.lat, 8500),
        });
      move.current("init");
      const url = location.origin + sources[v.provider].url;
      const options: import("cesium").Cesium3DTileset.ConstructorOptions = {
        showCreditsOnScreen: true,
        maximumScreenSpaceError: regional ? Math.min(v.detail, 10) : v.detail,
        dynamicScreenSpaceError: true,
        foveatedScreenSpaceError: true,
        cullRequestsWhileMoving: true,
        preferLeaves: false,
        imageBasedLighting: new C.ImageBasedLighting({
          imageBasedLightingFactor: new C.Cartesian2(1, 0.45),
        }),
        cacheBytes: limits.mb * 1048576,
        maximumCacheOverflowBytes: 64 * 1048576,
        skipLevelOfDetail: false,
      };
      // The helper supplies Google attribution and session-aware child resources.
      // Only a non-secret routing label reaches Cesium. The relay adds the key.
      async function openGoogle() {
        const previous = C.GoogleMaps.mapTilesApiEndpoint;
        C.GoogleMaps.mapTilesApiEndpoint = location.origin + "/";
        try {
          return C.createGooglePhotorealistic3DTileset(
            {
              key: v.configured ? "local-session" : "anonymous-check",
              onlyUsingWithGoogleGeocoder: true,
            },
            options,
          );
        } finally {
          C.GoogleMaps.mapTilesApiEndpoint = previous;
        }
      }
      const tiles = await (google
        ? openGoogle()
        : C.Cesium3DTileset.fromUrl(url, options));
      if (google && !stopped) {
        w.creditDisplay.addStaticCredit(new C.Credit("Google Maps", true));
        tiles.tileLoad.addEventListener(() => counts.loaded++);
        w.scene.preRender.addEventListener(() => {
          counts.visible = 0;
        });
        let visible = 0;
        tiles.tileVisible.addEventListener(() => {
          visible++;
        });
        w.scene.postRender.addEventListener(() => {
          counts.visible = visible;
          if (visible) counts.frames++;
          visible = 0;
        });
        reporting = window.setInterval(() => {
          if (!stopped) v.onCounts({ ...counts });
        }, 900);
      }
      if (stopped) {
        tiles.destroy();
        return;
      }
      let errors = 0;
      tiles.tileFailed.addEventListener(() => {
        counts.failed++;
        if (!stopped && ++errors >= (google ? 1 : 4))
          void failure("Tile failed to render. Check the stream diagnostics.");
      });
      let shown = false;
      tiles.tileVisible.addEventListener(() => {
        if (shown || stopped) return;
        shown = true;
        clearTimeout(timer);
        wait(false);
      });
      tiles.initialTilesLoaded.addEventListener(() => {
        if (!stopped) ready(true);
      });
      const targetError = tiles.maximumScreenSpaceError;
      w.camera.moveStart.addEventListener(() => {
        tiles.maximumScreenSpaceError = targetError * 1.7;
        w.resolutionScale = Math.min(0.85, limits.scale);
      });
      w.camera.moveEnd.addEventListener(() => {
        tiles.maximumScreenSpaceError = targetError;
        w.resolutionScale = limits.scale;
        w.scene.requestRender();
      });
      w.scene.primitives.add(tiles);
      const img = document.createElement("canvas");
      img.width = img.height = 512;
      const ctx = img.getContext("2d")!;
      const sw = geo(city, -500, 500),
        ne = geo(city, 500, -500);
      const rect = C.Rectangle.fromDegrees(...sw, ...ne);
      const bounds = w.entities.add({
        rectangle: {
          coordinates: rect,
          material: C.Color.TRANSPARENT,
          outline: true,
          outlineColor: C.Color.WHITE.withAlpha(0.86),
          height: 910,
        },
      });
      let layer: import("cesium").Entity | undefined;
      update.current = () => {
        const f = current.current.frame || [];
        if (layer) w.entities.remove(layer);
        if (f.length || gisRef.current || current.current.route) {
          const n = Math.sqrt(f.length),
            d = 512 / n;
          ctx.clearRect(0, 0, 512, 512);
          f.forEach((h, i) => {
            if (h >= 0.005) {
              ctx.fillStyle = tint(h);
              ctx.fillRect((i % n) * d, Math.floor(i / n) * d, d, d);
            }
          });
          const stroke = (pts: number[][], color: string, width: number) => {
            ctx.beginPath();
            pts.forEach(([x, y], i) =>
              ctx[i ? "lineTo" : "moveTo"](
                (x + 500) * 0.512,
                (y + 500) * 0.512,
              ),
            );
            ctx.lineWidth = width;
            ctx.strokeStyle = color;
            ctx.stroke();
          };
          if (gisRef.current) {
            const colors: Record<string, string> = {
              building: "#fff9dc",
              water: "#21ceff",
              road: "#ffbc55",
              drain: "#e87dff",
              channel: "#19e4c4",
            };
            for (const o of city.objects)
              if (!current.current.hidden.includes(o.kind))
                stroke(
                  o.pts,
                  colors[o.kind] || "#ffffff",
                  o.kind === "building" ? 0.8 : 1.5,
                );
          }
          if (current.current.route)
            stroke(current.current.route, "#23ff81", 4);
          const image = document.createElement("canvas");
          image.width = image.height = 512;
          image.getContext("2d")!.drawImage(img, 0, 0);
          layer = w.entities.add({
            rectangle: {
              coordinates: rect,
              classificationType: C.ClassificationType.CESIUM_3D_TILE,
              material: new C.ImageMaterialProperty({
                image,
                transparent: true,
                color: C.Color.WHITE.withAlpha(0.62),
              }),
            },
          });
        }
        bounds.show = boundaryRef.current;
        w.scene.requestRender();
      };
      update.current();
      w.screenSpaceEventHandler.setInputAction(
        (e: { position: import("cesium").Cartesian2 }) => {
          if (!w.scene.pickPositionSupported) return;
          const p = w.scene.pickPosition(e.position);
          if (!p) return;
          focus = p;
          const c = C.Cartographic.fromCartesian(p),
            [x, y] = local(
              city,
              C.Math.toDegrees(c.longitude),
              C.Math.toDegrees(c.latitude),
            );
          if (Math.max(Math.abs(x), Math.abs(y)) > 500) return;
          const building = city.objects.findIndex((o) => {
            if (o.kind !== "building") return false;
            let hit = false;
            for (let i = 1; i < o.pts.length; i++) {
              const [a, b] = o.pts[i - 1],
                [d, e] = o.pts[i];
              if (b > y !== e > y && x < a + ((d - a) * (y - b)) / (e - b))
                hit = !hit;
            }
            return hit;
          });
          let closest = 4,
            id = building;
          if (id < 0)
            city.objects.forEach((o, i) => {
              if (o.kind !== "road") return;
              for (let j = 1; j < o.pts.length; j++) {
                const [a, b] = o.pts[j - 1],
                  [d, e] = o.pts[j],
                  dx = d - a,
                  dy = e - b;
                const t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1),
                  ),
                );
                const dist = Math.hypot(x - a - t * dx, y - b - t * dy);
                if (dist < closest) {
                  closest = dist;
                  id = i;
                }
              }
            });
          current.current.select({
            x,
            y,
            id,
            z: city.z[Math.min(31, Math.floor((y + 500) * 0.032))][
              Math.min(31, Math.floor((x + 500) * 0.032))
            ],
          });
        },
        C.ScreenSpaceEventType.LEFT_CLICK,
      );
    }
    timer = window.setTimeout(() => {
      if (!stopped)
        void failure("No visible tiles after 35 s. Coverage unknown.");
    }, 35000);
    init().catch(() => {
      if (!stopped)
        void failure(
          "Unable to load 3D Tiles. Check the tileset, API access or GPU.",
        );
    });
    return () => {
      stopped = true;
      clearInterval(reporting);
      clearTimeout(timer);
      viewer?.destroy();
      update.current = () => {};
    };
  }, [v.city, v.provider, v.quality, v.detail]);
  useEffect(
    () => update.current(),
    [v.frame, boundary, gis, v.hidden, v.route],
  );
  return (
    <>
      <div className="map" ref={el} />
      <div className="tools">
        {loading && <small>Loading geographic tiles…</small>}
        {!loading && !detail && <small>Refining view…</small>}
        {[
          ...(regional ? ["Region"] : []),
          "Orbit",
          "Plan",
          ...(regional ? [] : ["Drone", "Street"]),
          ...(v.provider === "Photorealistic" ? ["Globe"] : []),
        ].map((m) => (
          <button key={m} onClick={() => move.current(m)}>
            {m}
          </button>
        ))}
        <button onClick={() => setGis(!gis)}>
          {gis ? "Hide" : "Show"} GIS
        </button>
        {gis && <small>© OpenStreetMap contributors</small>}
        <button onClick={() => outline(!boundary)}>
          {boundary ? "Hide" : "Show"} boundary
        </button>
      </div>
    </>
  );
}
