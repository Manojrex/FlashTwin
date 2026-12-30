import React, { useEffect, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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
export function MapView(v: View) {
  const host = useRef<HTMLDivElement>(null),
    sync = useRef<(v: View) => void>(() => {});
  useEffect(() => {
    const el = host.current!,
      { objects, z } = v.city;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      el.textContent =
        "WebGL 2 unavailable. Enable hardware acceleration or use the numeric panels.";
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(40, 1, 1, 7000),
      canvas = renderer.domElement;
    el.append(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.maxPolarAngle = 1.5;
    controls.minDistance = 20;
    controls.maxDistance = 2400;
    const preset = (top = false) => {
      camera.position.set(top ? 0 : 390, top ? 1420 : 715, top ? 1 : 845);
      controls.target.set(0, 0, 0);
      controls.update();
    };
    preset();
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    const light = new T.DirectionalLight(0xffefd8, 2.35);
    light.position.set(-500, 750, 260);
    scene.add(light, new T.HemisphereLight(0xd4eeff, 0x496080, 1.65));
    scene.background = new T.Color(0x091928);
    const grid = new T.GridHelper(3000, 90, 0x234260, 0x142f42);
    grid.position.y = -18;
    scene.add(grid);
    const low = Math.min(...z.flat()),
      clamp = (i: number) => Math.max(0, Math.min(31, i));
    function elevation(x: number, y: number) {
      const a = (x + 500) * 0.032 - 0.5,
        b = (y + 500) * 0.032 - 0.5,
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
    const terrain = new T.PlaneGeometry(1000, 1000, 64, 64).rotateX(
        -Math.PI / 2,
      ),
      pos = terrain.attributes.position;
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const h = elevation(pos.getX(i), pos.getZ(i));
      pos.setY(i, h);
      colors.push(
        ...new T.Color(0x245255).lerp(new T.Color(0x678078), h / 40).toArray(),
      );
    }
    terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    terrain.computeVertexNormals();
    const ground = new T.Mesh(
      terrain,
      new T.MeshStandardMaterial({ vertexColors: true, transparent: true }),
    );
    scene.add(ground);
    const groups: Record<string, T.BufferGeometry[]> = {},
      ids: Record<string, number[]> = {},
      layers: Record<string, T.Mesh> = {};
    const palette: Record<string, number> = {
      building: 0xa9c4d8,
      water: 0x0084ad,
      road: 0x293846,
      channel: 0x00bceb,
      drain: 0xffb246,
    };
    objects.forEach(({ kind, pts, h, props }, id) => {
      const path = pts.map(([x, y]) => new T.Vector2(x, -y));
      let g: T.BufferGeometry;
      if (kind === "building" || kind === "water") {
        const shape = new T.Shape(path);
        g =
          kind === "building"
            ? new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
            : new T.ShapeGeometry(shape).toNonIndexed();
        g.rotateX(-Math.PI / 2);
        const a = g.attributes.position;
        for (let i = 0; i < a.count; i++)
          a.setY(i, a.getY(i) + elevation(a.getX(i), a.getZ(i)) + 0.15);
      } else {
        const curve = new T.CurvePath<T.Vector3>();
        const nodes = pts.map(
          ([x, y]) =>
            new T.Vector3(
              x,
              elevation(x, y) + (kind === "drain" ? -5 : 0.35),
              y,
            ),
        );
        nodes
          .slice(1)
          .forEach((p, i) => curve.add(new T.LineCurve3(nodes[i], p)));
        const w =
          kind === "road"
            ? /primary|trunk|motorway/.test(String(props.class))
              ? 6
              : 2.7
            : 2;
        g = new T.TubeGeometry(
          curve,
          Math.max(nodes.length * 2, Math.ceil(curve.getLength() / 6)),
          w,
          6,
          false,
        ).toNonIndexed();
        const a = g.attributes.position;
        for (let i = 0; i < a.count; i++) {
          let x = a.getX(i),
            y = a.getZ(i);
          a.setY(
            i,
            elevation(x, y) +
              (kind === "drain" ? -5 : 0.5) +
              0.09 * (a.getY(i) - elevation(x, y)),
          );
        }
      }
      (groups[kind] ??= []).push(g);
      (ids[kind] ??= []).push(
        ...Array(g.attributes.position.count / 3).fill(id),
      );
    });
    for (const [k, geos] of Object.entries(groups)) {
      const m = new T.Mesh(
        mergeGeometries(geos),
        new T.MeshStandardMaterial({
          color: palette[k],
          side: T.DoubleSide,
          roughness: 0.8,
        }),
      );
      layers[k] = m;
      m.name = k;
      scene.add(m);
      if (k === "building") {
        const edge = new T.LineSegments(
          new T.EdgesGeometry(m.geometry, 35),
          new T.LineBasicMaterial({
            color: 0x36526b,
            opacity: 0.52,
            transparent: true,
          }),
        );
        m.add(edge);
      }
    }
    const marker = new T.Mesh(
      new T.SphereGeometry(4),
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
    const indices = new T.BufferAttribute(new Uint16Array(wp.count), 1);
    wetGeo.setIndex(indices);
    const original = wp.array.slice();
    let initialized = false;
    const line = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffcf50, depthTest: false }),
    );
    line.renderOrder = 9;
    scene.add(line);
    let state = v;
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
      renderer.setPixelRatio(Math.min(devicePixelRatio, next.quality));
      const under = next.mode === "Subsurface";
      ground.material.opacity = under ? 0.16 : 1;
      ground.material.depthWrite = !under;
      for (const [k, m] of Object.entries(layers))
        m.visible =
          !next.hidden.includes(k) &&
          (!under || ["drain", "channel"].includes(k));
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
          const color = new T.Color(
            depth > 0.3 ? 0x624aff : depth > 0.1 ? 0x007bff : 0x00e9ff,
          );
          for (let i = j; i < j + 3; i++) {
            indices.setX(count++, i);
            wp.setY(i, original[i * 3 + 1] + 0.85 + depth);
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
          ...Object.values(layers).filter((m) => m.visible),
          ...(state.mode === "Subsurface" ? [] : [ground]),
        ],
        false,
      )[0];
      if (!hit) return;
      const { x, z: y } = hit.point;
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
    const resize = new ResizeObserver(() => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      draw();
    });
    resize.observe(el);
    el.querySelectorAll("button").forEach(
      (b, i) =>
        (b.onclick = () => {
          if (i < 2) preset(!!i);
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
      resize.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.LineSegments) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      canvas.remove();
    };
  }, [v.city]);
  useEffect(() => sync.current(v), [v]);
  return (
    <div className="map" ref={host}>
      <div className="tools">
        <button>Orbit</button>
        <button>Plan</button>
        <button>Capture</button>
      </div>
    </div>
  );
}
