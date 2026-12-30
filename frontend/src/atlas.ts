import { engine } from "./Geo";
import { budget } from "./providers";
import { tint } from "./coords";
export type Place = [string, string, number, number, string];
export type XY = [number, number];
export type Path = [string, string, XY[], number?, string?, number?];
export type Config = {
  bounds: number[];
  center: XY;
  name: string;
  width: number;
};
export type Detail = { names: Place[]; paths: Path[] };
export type Result = {
  terrain: { bounds: number[] };
  frames: {
    depth: number[];
    minute: number;
    maximum: number;
    extent: number;
  }[];
  balance: { residual: number };
  maxFaceSpeed: number[];
  flowOffset: number[];
  peak: number[];
  arrival: number[];
  duration: number[];
};
export async function json(url: string, opt?: RequestInit) {
  const r = await fetch(url, opt);
  if (!r.ok)
    throw Error((await r.json().catch(() => ({}))).detail || r.statusText);
  return r.json();
}
export function distance(a: XY, b: XY) {
  return Math.hypot((a[0] - b[0]) * 108500, (a[1] - b[1]) * 111320);
}
export async function atlas(
  node: HTMLDivElement,
  cfg: Config,
  places: Place[],
  lines: Path[],
  dem: Int16Array,
  select: (p: Place) => void,
  zoom: (p: XY | null) => void,
  info: (s: string) => void,
  ready: () => void,
  quality: number,
  google: boolean,
) {
  const C = await engine(),
    [w, s, e, n] = cfg.bounds;
  const height = ([x, y]: XY) =>
    dem[
      Math.min(2047, Math.max(0, Math.floor(((n - y) / (n - s)) * 2048))) *
        2048 +
        Math.min(2047, Math.max(0, Math.floor(((x - w) / (e - w)) * 2048)))
    ] || 900;
  const ref = new Image();
  ref.src = "/atlas/surface.jpg";
  await ref.decode();
  const temp = document.createElement("canvas");
  temp.width = temp.height = ref.width;
  const c = temp.getContext("2d")!;
  c.drawImage(ref, 0, 0);
  const pixels = c.getImageData(0, 0, ref.width, ref.height).data;
  temp.width = 0;
  function surface([x, y]: XY) {
    const i =
      4 *
      (Math.floor(((n - y) / (n - s)) * ref.height) * ref.width +
        Math.floor(((x - w) / (e - w)) * ref.width));
    const color = (j: number) =>
      Math.min(225, 51 + (pixels[i + j] ?? 135) * 0.72);
    return C.Color.fromBytes(color(0), color(1), color(2));
  }
  const pos = (p: XY, d = 0) => C.Cartesian3.fromDegrees(...p, height(p) + d);
  const v = new C.Viewer(node, {
    baseLayer: false,
    baseLayerPicker: false,
    globe: false,
    skyBox: false,
    skyAtmosphere: false,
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
  const scene = v.scene;
  scene.backgroundColor = C.Color.fromCssColorString("#091621");
  if (scene.sun) scene.sun.show = false;
  if (scene.moon) scene.moon.show = false;
  scene.light = new C.DirectionalLight({
    direction: new C.Cartesian3(-0.5, -0.8, -0.4),
    intensity: 1.3,
  });
  v.resolutionScale = budget(quality).scale;
  scene.postProcessStages.fxaa.enabled = quality >= 1;
  const options = {
    showCreditsOnScreen: true,
    maximumScreenSpaceError: quality < 1 ? 12 : quality > 1 ? 4 : 7,
    cacheBytes: budget(quality).mb * 1048576,
    maximumCacheOverflowBytes: 48 * 1048576,
    cullRequestsWhileMoving: true,
  };
  async function stream() {
    if (!google)
      return C.Cesium3DTileset.fromUrl("/atlas/tileset.json", options);
    const prev = C.GoogleMaps.mapTilesApiEndpoint;
    try {
      C.GoogleMaps.mapTilesApiEndpoint = location.origin + "/";
      return C.createGooglePhotorealistic3DTileset(
        { key: "local-session", onlyUsingWithGoogleGeocoder: true },
        options,
      );
    } finally {
      C.GoogleMaps.mapTilesApiEndpoint = prev;
    }
  }
  let tiles: import("cesium").Cesium3DTileset;
  try {
    tiles = await stream();
  } catch (err) {
    v.destroy();
    throw err;
  }
  scene.primitives.add(tiles);
  tiles.tileVisible.addEventListener(ready);
  tiles.tileFailed.addEventListener(() =>
    info("Tile request failed · check coverage or retry"),
  );
  scene.renderError.addEventListener(() =>
    info("Rendering failed · switch quality or reload"),
  );
  function fly(p: XY, range = 1350, pitch = -52, duration = 1.25) {
    v.camera.flyToBoundingSphere(new C.BoundingSphere(pos(p), 1), {
      duration,
      offset: new C.HeadingPitchRange(0, C.Math.toRadians(pitch), range),
    });
  }
  const home = (duration = 1.15) =>
    fly(
      cfg.center,
      58000 *
        Math.max(
          1,
          node.clientWidth / node.clientHeight,
          node.clientHeight / node.clientWidth,
        ),
      -89.95,
      duration,
    );
  home(0);
  const labels = places
    .filter((r) => ["city", "town", "suburb"].includes(r[1]))
    .sort(
      (a, b) =>
        ["city", "town", "suburb"].indexOf(a[1]) -
        ["city", "town", "suburb"].indexOf(b[1]),
    );
  const taken: XY[] = [];
  for (const r of labels) {
    const p: XY = [r[2], r[3]];
    if (
      taken.some(
        (q) =>
          Math.hypot(
            ((p[0] - q[0]) * 108500) / 11500,
            ((p[1] - q[1]) * 111320) / 5000,
          ) < 1,
      )
    )
      continue;
    taken.push(p);
    v.entities.add({
      position: pos(p, 180),
      label: {
        text: r[0],
        font: r[1] == "city" ? "bold 19px sans-serif" : "bold 13px sans-serif",
        outlineWidth: 3,
        outlineColor: C.Color.BLACK,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        distanceDisplayCondition: new C.DistanceDisplayCondition(4500, 140000),
        disableDepthTestDistance: Infinity,
      },
      name: r[0],
    });
  }
  const marker = v.entities.add({
    point: {
      pixelSize: 11,
      color: C.Color.AQUA,
      outlineColor: C.Color.BLACK,
      outlineWidth: 2,
      disableDepthTestDistance: Infinity,
    },
  });
  function at(px: import("cesium").Cartesian2): XY | null {
    const hit = scene.pickPositionSupported && scene.pickPosition(px);
    if (!hit) return null;
    const c = C.Cartographic.fromCartesian(hit),
      x = C.Math.toDegrees(c.longitude),
      y = C.Math.toDegrees(c.latitude);
    return x >= w && x <= e && y >= s && y <= n ? [x, y] : null;
  }
  v.screenSpaceEventHandler.setInputAction(
    ({ position }: { position: import("cesium").Cartesian2 }) => {
      const item = scene.pick(position)?.id;
      if (item?.feature) {
        select(item.feature);
        return;
      }
      const p = at(position);
      if (p) select([item?.name || "Map selection", "point", ...p, ""]);
    },
    C.ScreenSpaceEventType.LEFT_CLICK,
  );
  v.camera.moveEnd.addEventListener(() => {
    if (v.camera.positionCartographic.height > 5400) {
      zoom(null);
      return;
    }
    const p = at(new C.Cartesian2(node.clientWidth / 2, node.clientHeight / 2));
    if (p) zoom(p);
  });
  let buildings: import("cesium").Primitive | undefined;
  function models(paths: Path[], focus: XY, show: boolean) {
    if (buildings) scene.primitives.remove(buildings);
    buildings = undefined;
    if (!show || google) return 0;
    const parts = paths
      .filter((r) => r[0] === "building" && r[2].length >= 4)
      .sort((a, b) => distance(a[2][0], focus) - distance(b[2][0], focus))
      .slice(0, quality < 1 ? 180 : quality > 1 ? 1100 : 550);
    const instances = parts.map((r, i) => {
      const p = r[2][0],
        h = r[3] && r[3] > 0 ? r[3] : 6;
      const feature: Place = [
        r[4] || "Building " + (r[5] || i),
        "Reconstructed · " + h + " m " + (r[3] ? "render height" : "estimate"),
        ...p,
        "",
      ];
      return new C.GeometryInstance({
        id: { feature },
        geometry: C.PolygonGeometry.fromPositions({
          positions: r[2].slice(0, -1).map((a) => pos(a)),
          height: height(p) - 5,
          extrudedHeight: height(p) + h,
          vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: {
          color: C.ColorGeometryInstanceAttribute.fromColor(surface(p)),
        },
      });
    });
    if (instances.length)
      buildings = scene.primitives.add(
        new C.Primitive({
          geometryInstances: instances,
          appearance: new C.PerInstanceColorAppearance({
            closed: true,
            translucent: false,
          }),
        }),
      );
    scene.requestRender();
    return parts.length;
  }
  const rasters: import("cesium").Entity[] = [];
  function draw(
    flags: string[],
    detail: Path[],
    poly: XY[],
    result: Result | undefined,
    index: number,
    metric: string,
  ) {
    rasters.splice(0).forEach((a) => v.entities.remove(a));
    function raster(
      b: number[],
      size: number,
      paint: (ctx: CanvasRenderingContext2D, project: (p: XY) => XY) => void,
      alpha = 1,
    ) {
      const image = document.createElement("canvas");
      image.width = image.height = size;
      const ctx = image.getContext("2d")!;
      paint(ctx, ([x, y]) => [
        ((x - b[0]) / (b[2] - b[0])) * size,
        ((b[3] - y) / (b[3] - b[1])) * size,
      ]);
      rasters.push(
        v.entities.add({
          rectangle: {
            coordinates: C.Rectangle.fromDegrees(b[0], b[1], b[2], b[3]),
            classificationType: C.ClassificationType.CESIUM_3D_TILE,
            material: new C.ImageMaterialProperty({
              image,
              transparent: true,
              color: C.Color.WHITE.withAlpha(alpha),
            }),
          },
        }),
      );
    }
    function vectors(rows: Path[], bounds: number[], size: number) {
      raster(bounds, size, (ctx, project) => {
        if (
          rows === lines &&
          flags.some((k) => ["Elevation", "Contours", "Slope"].includes(k))
        ) {
          const a = ctx.createImageData(size, size);
          for (let i = 0; i < dem.length; i++) {
            const t = (dem[i] - 650) / 430;
            const dx = (dem[i + 1] ?? dem[i]) - dem[i],
              dy = (dem[i + size] ?? dem[i]) - dem[i];
            const slope = Math.min(1, Math.hypot(dx, dy) / 6);
            if (flags.includes("Elevation"))
              a.data.set([230 * t, 170, 255 * (1 - t), 154], i * 4);
            if (flags.includes("Slope"))
              a.data.set([slope * 250, (1 - slope) * 235, 120, 135], i * 4);
            if (
              flags.includes("Contours") &&
              [dx, dy].some(
                (d) =>
                  Math.floor((dem[i] + d) / 20) !== Math.floor(dem[i] / 20),
              )
            )
              a.data.set([255, 248, 211, 224], i * 4);
          }
          ctx.putImageData(a, 0, 0);
        }
        for (const [k, c, points] of rows) {
          const type = (
            {
              water: "Lakes",
              waterway: "Channels",
              ward: "Wards",
              bbmp: "BBMP",
              building: "Footprints",
              park: "Parks",
              aeroway: "Transit",
              transportation: ["rail", "transit"].includes(c)
                ? "Transit"
                : "Roads",
            } as Record<string, string>
          )[k];
          const street =
            rows !== lines &&
            type === "Roads" &&
            !google &&
            flags.includes("Street detail");
          if (!flags.includes(type) && !street) continue;
          ctx.beginPath();
          points.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...project(p)));
          ctx.strokeStyle = (
            {
              Lakes: "#5cd5ff",
              Channels: "#4ce1eb",
              Roads: "#f6ce80",
              Transit: "#f49be1",
              Wards: "#a9d8ee",
              BBMP: "#54ffcb",
              Footprints: "#f9edd2",
              Parks: "#a3dc8b",
            } as Record<string, string>
          )[type];
          ctx.lineWidth = type === "BBMP" ? 5 : type === "Transit" ? 3 : 1.4;
          if (street && !flags.includes("Roads")) {
            const width =
              (
                {
                  motorway: 16,
                  trunk: 14,
                  primary: 12,
                  secondary: 10,
                  tertiary: 8,
                  minor: 6,
                  service: 4,
                  path: 2,
                } as Record<string, number>
              )[c] || 5;
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.lineWidth = (width * size) / ((bounds[2] - bounds[0]) * 108500);
            ctx.strokeStyle = "#444449ca";
            ctx.stroke();
            if (width > 7) {
              ctx.lineWidth = 0.6;
              ctx.strokeStyle = "#eee3c480";
              ctx.setLineDash([3, 4]);
              ctx.stroke();
            }
            ctx.restore();
            continue;
          }
          if (type === "Lakes") {
            ctx.fillStyle = "#1587de9e";
            ctx.fill();
          }
          ctx.stroke();
        }
        if (rows === lines && poly.length) {
          ctx.beginPath();
          poly.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...project(p)));
          ctx.closePath();
          ctx.strokeStyle = "#ffff90";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      });
    }
    if (flags.some((k) => k !== "Street detail") || poly.length)
      vectors(lines, cfg.bounds, 2048);
    if (detail.length && flags.length) {
      let left = e,
        right = w,
        top = s,
        bottom = n;
      for (const r of detail)
        for (const [x, y] of r[2]) {
          left = Math.min(x, left);
          right = Math.max(x, right);
          top = Math.max(top, y);
          bottom = Math.min(bottom, y);
        }
      vectors(detail, [left, bottom, right, top], 1024);
    }
    if (result) {
      const data =
        metric === "Speed"
          ? result.maxFaceSpeed
          : metric === "Peak"
            ? result.peak
            : metric === "Arrival"
              ? result.arrival
              : metric === "Duration"
                ? result.duration
                : result.frames[index].depth;
      const dim = Math.sqrt(data.length);
      raster(
        result.terrain.bounds,
        512,
        (ctx) =>
          data.forEach((h, i) => {
            if (metric === "Speed") {
              if (h <= 0) return;
              ctx.fillStyle = "hsl(" + Math.max(0, 210 - 210 * h) + " 90% 55%)";
            } else if (metric === "Arrival" || metric === "Duration") {
              if (h < 0 || (!h && metric === "Duration")) return;
              ctx.fillStyle = "hsl(" + Math.min(220, h / 22) + " 84% 55%)";
            } else {
              if (h < 0.005) return;
              ctx.fillStyle = tint(h);
            }
            ctx.fillRect(
              ((i % dim) * 512) / dim,
              (Math.floor(i / dim) * 512) / dim,
              512 / dim,
              512 / dim,
            );
            if (metric === "Speed") {
              const d = result.flowOffset[i];
              ctx.fillStyle = "#fff";
              ctx.font = "bold 13px sans-serif";
              ctx.fillText(
                d === 1 ? "→" : d === -1 ? "←" : d === dim ? "↓" : "↑",
                (((i % dim) + 0.5) * 512) / dim - 6,
                ((Math.floor(i / dim) + 0.5) * 512) / dim + 4,
              );
            }
          }),
        0.68,
      );
    }
    scene.requestRender();
  }
  return {
    home: () => {
      marker.show = false;
      home();
    },
    fly,
    draw,
    models,
    height,
    mark: (p: XY) => {
      marker.show = true;
      marker.position = new C.ConstantPositionProperty(pos(p, 15));
      scene.requestRender();
    },
    destroy: () => v.destroy(),
  };
}
