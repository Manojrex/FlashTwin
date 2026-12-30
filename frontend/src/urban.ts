import * as T from "three";
import { random, materials } from "./materials.ts";
import type { City } from "./Map";
type P = number[];
type Surface = (x: number, z: number) => number;
export type Style = {
  detail: number;
  terrain: number;
  size: number;
  shadow: number;
  trees: number;
  shine: number;
  ao: boolean;
  aa: boolean;
  distance: number;
  tile: number;
  haze: boolean;
  tone: boolean;
  night: boolean;
};
class Batch {
  positions: number[] = [];
  uv: number[] = [];
  ids: number[] = [];
  colors: number[] = [];
  tri(a: P, b: P, c: P, id: number, col: T.Color, uv: number[]) {
    this.positions.push(...a, ...b, ...c);
    this.uv.push(...uv);
    this.ids.push(id);
    for (let i = 0; i < 3; i++) this.colors.push(col.r, col.g, col.b);
  }
  quad(a: P, b: P, c: P, d: P, id: number, col: T.Color, u: number, v: number) {
    this.tri(a, b, c, id, col, [0, 0, u, 0, u, v]);
    this.tri(a, c, d, id, col, [0, 0, u, v, 0, v]);
  }
  make() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    return g;
  }
}
const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function inside([x, y]: P, pts: P[]) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i],
      [c, d] = pts[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}
export function build(
  city: City,
  elev: Surface,
  opt: Style,
  mat: ReturnType<typeof materials>,
) {
  const batches: Record<string, Batch> = {},
    paints: Record<string, T.Material> = {},
    layers: Record<string, T.Group> = {},
    ids: Record<string, number[]> = {};
  const props: Record<string, { m: T.Matrix4; c: T.Color }[]> = {};
  const group = (name: string) => (layers[name] ??= new T.Group());
  function batch(kind: string, material: T.Material, name: string) {
    const key = kind + ":" + name;
    paints[key] = material;
    return (batches[key] ??= new Batch());
  }
  const occupied = new Uint8Array(500 * 500);
  const index = (x: number, z: number) =>
    Math.floor((z + 500) / 2) * 500 + Math.floor((x + 500) / 2);
  function mark(x: number, z: number, r: number) {
    for (let j = -r; j <= r; j += 2)
      for (let i = -r; i <= r; i += 2) occupied[index(x + i, z + j)] = 1;
  }
  function add(
    kind: string,
    type: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle: number,
    color: number,
    tilt = 0,
  ) {
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(tilt, -angle, 0, "YXZ")),
      new T.Vector3(w, h, d),
    );
    (props[kind + ":" + type] ??= []).push({ m, c: new T.Color(color) });
  }
  const white = new T.Color(0xffffff);
  city.objects.forEach(({ pts, h, kind, props: p }, id) => {
    if (kind !== "building" && kind !== "water") return;
    const rand = random(Math.imul(id, 2654435761) + 822),
      ring = pts.slice(0, -1);
    if (ring.length < 3) return;
    const xs = ring.map((v) => v[0]),
      zs = ring.map((v) => v[1]),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    for (let x = minX - 1; x <= maxX + 1; x += 2)
      for (let z = minZ - 1; z <= maxZ + 1; z += 2)
        if (kind === "building" || inside([x, z], ring))
          occupied[index(x, z)] = 1;
    const triangles = T.ShapeUtils.triangulateShape(
      ring.map(([x, z]) => new T.Vector2(x, z)),
      [],
    );
    const heights = ring.map(([x, z]) => elev(x, z));
    const top = Math.max(...heights) + h;
    const area = (maxX - minX) * (maxZ - minZ);
    const category = String(p.usage || p.building || p.category || "");
    const style = /office|commercial|mall|shopping/.test(category)
      ? 2
      : /warehouse|industrial/.test(category)
        ? 3
        : /school|hospital/.test(category)
          ? 4
          : /hotel|apartment|mixed/.test(category)
            ? 1
            : h >= 20
              ? area > 3000
                ? 2
                : 1
              : area > 1700
                ? 3
                : Math.floor(rand() * 2);
    const slope =
      kind === "building" &&
      ring.length === 4 &&
      (style === 3 || (style === 0 && rand() < 0.36));
    const roof = batch(kind, kind === "water" ? mat.water : mat.roof, "deck");
    const color = new T.Color(
      slope
        ? [0xba6947, 0xc7855e, 0x939da6, 0x936149][id % 4]
        : [0xe8dfd2, 0xbabdbc, 0xffffff, 0xc3b59d, 0xadb6b7][id % 5],
    );
    const deck = ([x, z]: P, y = top) => [
      x,
      kind === "water" ? elev(x, z) + 0.12 : y,
      z,
    ];
    const face = (a: P, b: P, c: P) =>
      roof.tri(a, b, c, id, color, [a[0], a[2], b[0], b[2], c[0], c[2]]);
    if (!slope)
      for (const [i, j, k] of triangles)
        face(deck(ring[i]), deck(ring[j]), deck(ring[k]));
    if (kind === "water") return;
    const walls = batch(kind, mat.walls[style], "wall" + style);
    const tint = new T.Color(
      [0xfffcf1, 0xeaced0, 0xe6c197, 0xd9f2ef, 0xf8edcb, 0xccd5da, 0xf7f7fa][
        Math.floor(rand() * 7)
      ],
    );
    const longest = ring
      .map((a, i) => dist(a, pts[i + 1]))
      .reduce((m, d, i, all) => (d > all[m] ? i : m), 0);
    const mid = (a: P, b: P) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (slope) {
      const [a, b, c, d] = Array.from(
          { length: 4 },
          (_, i) => ring[(i + longest) % 4],
        ),
        y = top + Math.min(3, dist(b, c) * 0.24);
      const u = deck(mid(a, d), y),
        v = deck(mid(b, c), y);
      face(deck(a), deck(b), v);
      face(deck(a), v, u);
      face(deck(d), deck(c), v);
      face(deck(d), v, u);
      face(deck(a), deck(d), u);
      face(deck(b), deck(c), v);
    }
    const floors = Math.max(1, Math.round(h / 3.25));
    const sign = T.ShapeUtils.isClockWise(
      ring.map(([x, z]) => new T.Vector2(x, z)),
    )
      ? 1
      : -1;
    ring.forEach((a, i) => {
      const b = pts[i + 1],
        len = dist(a, b);
      if (len < 0.1) return;
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]),
        [x, z] = mid(a, b),
        base = top - h;
      const edge = (
        offset: number,
        y: number,
        w: number,
        height: number,
        d: number,
        color: number,
      ) =>
        add(
          kind,
          "box",
          x - sign * Math.sin(angle) * offset,
          y,
          z + sign * Math.cos(angle) * offset,
          w,
          height,
          d,
          angle,
          color,
        );
      walls.quad(
        deck(a, base),
        deck(b, base),
        deck(b),
        deck(a),
        id,
        tint,
        Math.max(1, Math.round(len / 3.4)) / 4,
        floors / 4,
      );
      const bottom = Math.min(...heights) - 0.6;
      roof.quad(
        deck(a, bottom),
        deck(b, bottom),
        deck(b, base),
        deck(a, base),
        id,
        new T.Color(0x96958a),
        len,
        base - bottom,
      );
      if (opt.detail && !slope) edge(0, top + 0.23, len, 0.5, 0.22, 0xeee5d6);
      if (i === longest && len > 4 && opt.detail) {
        edge(0.12, base + 1.2, 1.75, 2.42, 0.28, 0x40372c);
        edge(0.65, base + 2.6, 3.2, 0.18, 1.6, 0xece7d7);
        if (style === 1 && len > 7)
          for (let j = 1; j < Math.min(25, floors); j++) {
            const y = base + (j * h) / floors;
            edge(0.68, y, Math.min(len * 0.75, 14), 0.25, 1.52, 0xf5f2e6);
            edge(
              1.34,
              y + 0.56,
              Math.min(len * 0.75, 14),
              0.98,
              0.12,
              0x526364,
            );
          }
      }
    });
    if (!slope && opt.detail) {
      for (let i = 0; i < Math.min(8, 1 + area / 400); i++) {
        const x = minX + (maxX - minX) * (0.2 + 0.6 * rand()),
          z = minZ + (maxZ - minZ) * (0.2 + 0.6 * rand());
        if (
          ![
            [-2, -2],
            [2, 2],
            [-2, 2],
            [2, -2],
          ].every(([a, b]) => inside([x + a, z + b], ring))
        )
          continue;
        if (i === 0) {
          add(kind, "box", x, top + 1.2, z, 3.2, 2.4, 3, 0, 0xd5cbbc);
          add(kind, "cylinder", x, top + 3, z, 1.5, 1.25, 1.5, 0, 0x30373a);
        } else if (i % 2)
          add(kind, "box", x, top + 0.52, z, 3, 0.15, 2.2, 0, 0x213951, -0.25);
        else add(kind, "box", x, top + 0.65, z, 2.2, 1.3, 1.6, 0, 0x999d95);
      }
    }
  });
  const roadside: P[] = [];
  city.objects.forEach(({ kind, pts, props: p }, id) => {
    if (!["road", "drain", "channel"].includes(kind)) return;
    const cls = String(p.class),
      major = /trunk|primary|motorway/.test(cls),
      w =
        kind !== "road"
          ? 1.85
          : major
            ? 5.6
            : /path|track/.test(cls)
              ? 1.12
              : cls === "tertiary"
                ? 4
                : 2.6;
    const base = kind === "drain" ? -5 : kind === "channel" ? 0.26 : 0.24;
    const road = batch(kind, kind === "road" ? mat.road : mat.water, "strip");
    let length = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        len = dist(a, b);
      if (len < 0.01) continue;
      const dx = (b[0] - a[0]) / len,
        dz = (b[1] - a[1]) / len;
      function coord(t: number, lateral: number, y: number) {
        const x = a[0] + dx * t - dz * lateral,
          z = a[1] + dz * t + dx * lateral;
        return [x, elev(x, z) + base + y, z];
      }
      const n = Math.ceil(len / 4);
      for (let j = 0; j < n; j++) {
        const s = (j * len) / n,
          t = ((j + 1) * len) / n;
        function strip(offset: number, width: number, up: number, col: number) {
          const l = offset - width / 2,
            r = offset + width / 2;
          road.quad(
            coord(s - 0.08, l, up),
            coord(t + 0.08, l, up),
            coord(t + 0.08, r, up),
            coord(s - 0.08, r, up),
            id,
            new T.Color(col),
            t - s,
            width,
          );
        }
        strip(0, w * 2, 0, kind === "drain" ? 0xffb246 : 0xffffff);
        const [x, y, z] = coord(s, 0, 0);
        mark(x, z, w + 1.7);
        if (kind !== "road") continue;
        if (w > 3) {
          for (const side of [-1, 1]) {
            strip(side * (w + 0.68), 1.36, 0.12, 0xd5cdb9);
            strip(side * w, 0.24, 0.19, 0xf1eedb);
            strip(side * (w - 0.32), 0.12, 0.047, 0xfff9c6);
          }
          if (Math.floor((length + s) / 5) % 2 === 0)
            strip(0, 0.17, 0.045, 0xffffff);
          if (major) strip(-w * 0.86, 0.16, 0.05, 0xebbd58);
          if (
            Math.floor((length + s) / 32) !== Math.floor((length + t) / 32) &&
            opt.detail
          ) {
            const [lx, ly, lz] = coord(t, w + 0.35, 0);
            add(
              kind,
              "cylinder",
              lx,
              ly + 3.7,
              lz,
              0.15,
              7.4,
              0.15,
              0,
              0x626361,
            );
            add(
              kind,
              "bulb",
              lx,
              ly + 7.4,
              lz,
              1.2,
              0.26,
              0.58,
              Math.atan2(dz, dx),
              opt.night ? 0xffd27b : 0xd4d6ce,
            );
          }
        }
        if (Math.floor((length + s) / 10) !== Math.floor((length + t) / 10)) {
          const [tx, , tz] = coord(t, (w + 3.5) * (j % 2 ? 1 : -1), 0);
          roadside.push([tx, tz]);
        }
      }
      length += len;
    }
  });
  const rng = random(932);
  function plant(x: number, z: number) {
    if (Math.abs(x) > 496 || Math.abs(z) > 496 || occupied[index(x, z)]) return;
    const h = 1.5 + rng() * 10,
      r = h * (0.24 + 0.19 * rng()),
      y = elev(x, z);
    mark(x, z, Math.floor(r));
    add(
      "vegetation",
      "cylinder",
      x,
      y + h * 0.32,
      z,
      0.12 + h * 0.028,
      h * 0.64,
      0.13 + h * 0.028,
      0,
      0x594937,
    );
    const leaf = [0x537036, 0x2e582f, 0x879645, 0x587945, 0x40612c, 0x77994b][
      Math.floor(rng() * 6)
    ];
    const k = opt.detail ? 3 : 1;
    for (let i = 0; i < k; i++)
      add(
        "vegetation",
        "tree",
        x + Math.cos(i * 2) * r * 0.35,
        y + h * (0.67 + rng() * 0.13),
        z + Math.sin(i * 2) * r * 0.35,
        r * (0.7 + rng() * 0.3),
        r * (0.85 + rng() * 0.42),
        r * 0.85,
        rng() * 6,
        leaf,
      );
  }
  for (const [x, z] of roadside) if (rng() < opt.trees) plant(x, z);
  for (let i = 0; i < 400 * opt.trees; i++) {
    const a = rng() * 1000 - 500,
      b = rng() * 1000 - 500;
    for (let j = 0; j < 18; j++)
      plant(a + rng() * 45 - 22, b + rng() * 45 - 22);
  }
  for (const [k, b] of Object.entries(batches)) {
    const mesh = new T.Mesh(b.make(), paints[k]);
    mesh.name = k;
    ids[k] = b.ids;
    mesh.castShadow = k.startsWith("building");
    mesh.receiveShadow = true;
    group(k.split(":")[0]).add(mesh);
  }
  for (const [k, items] of Object.entries(props)) {
    const [name, type] = k.split(":");
    const shape =
      type === "tree"
        ? new T.IcosahedronGeometry(1, opt.detail > 1 ? 1 : 0)
        : type === "cylinder"
          ? new T.CylinderGeometry(0.5, 0.5, 1, 8)
          : new T.BoxGeometry();
    const mesh = new T.InstancedMesh(
      shape,
      new T.MeshStandardMaterial({
        roughness: 0.86,
        flatShading: true,
        emissive: type === "bulb" && opt.night ? 0xffbb66 : 0,
      }),
      items.length,
    );
    items.forEach(({ m, c }, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group(name).add(mesh);
  }
  return { layers, ids };
}
