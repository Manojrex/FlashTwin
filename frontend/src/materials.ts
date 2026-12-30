import * as T from "three";
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function materials(
  size: number,
  night: boolean,
  ao: boolean,
  shine: number,
) {
  const rand = random(938);
  function grain(
    type: string,
    base: number[],
    contrast: number,
    scale: number,
  ) {
    const n = size,
      rgb = new Uint8Array(n * n * 4),
      normals = rgb.slice(),
      rough = rgb.slice();
    const values = new Float32Array(n * n);
    for (let level = 1; level < n; level *= 2) {
      const cells = Float32Array.from(
        { length: level ** 2 },
        () => rand() - 0.5,
      );
      for (let i = 0; i < n * n; i++) {
        const x = ((i % n) * level) / n,
          y = (Math.floor(i / n) * level) / n,
          a = x | 0,
          b = y | 0;
        const row = (j: number) =>
          T.MathUtils.lerp(
            cells[(j % level) * level + a],
            cells[(j % level) * level + ((a + 1) % level)],
            x - a,
          );
        values[i] += T.MathUtils.lerp(row(b), row(b + 1), y - b) * contrast;
      }
    }
    for (let i = 0; i < n * n; i++) {
      const v = values[i] + (rand() - 0.5) * contrast;
      for (let k = 0; k < 3; k++)
        rgb[4 * i + k] = Math.max(0, Math.min(255, base[k] + v));
      rgb[4 * i + 3] = 255;
      normals.set(
        [
          128 +
            Math.min(
              70,
              Math.max(-70, values[(i + 1) % values.length] - values[i]),
            ),
          128 +
            Math.min(
              70,
              Math.max(-70, values[(i + n) % values.length] - values[i]),
            ),
          253,
          255,
        ],
        i * 4,
      );
      rough.set([255, Math.min(255, Math.max(115, 217 + v)), 255, 255], 4 * i);
    }
    function tex(data: Uint8Array, color = false) {
      const t = new T.DataTexture(data, n, n);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.setScalar(scale);
      t.magFilter = T.LinearFilter;
      t.minFilter = T.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      if (color) t.colorSpace = T.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }
    const material = new T.MeshStandardMaterial({
      map: tex(rgb, true),
      normalMap: tex(normals),
      roughnessMap: tex(rough),
      vertexColors: true,
      side: T.DoubleSide,
    });
    material.name = type;
    return material;
  }
  function facade(style: number) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const p = c.getContext("2d")!;
    p.scale(size / 512, size / 512);
    function box(color: string, x: number, y: number, w: number, h: number) {
      p.fillStyle = color;
      p.fillRect(x, y, w, h);
    }
    box(
      ["#e3dacc", "#ddd6c6", "#667779", "#bf7952", "#e4e3db"][style],
      0,
      0,
      512,
      512,
    );
    for (let i = 0; i < 12000; i++)
      box(
        rand() > 0.5 ? "#0000000b" : "#ffffff18",
        rand() * 512,
        rand() * 512,
        2,
        2,
      );
    if (style === 3)
      for (let y = 0; y < 512; y += 6) {
        box("#673a3055", 0, y, 512, 1);
        for (let x = y % 12; x < 512; x += 18) box("#673a3055", x, y, 1, 6);
      }
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const glass = style === 2,
          w = glass ? 124 : style === 4 ? 85 : 62,
          h = glass ? 109 : style === 1 ? 82 : 60,
          x = i * 128 + (128 - w) / 2,
          y = j * 128 + 9 + (110 - h) / 2;
        if (ao) {
          box("#36221833", x + 3, y + 4, w + 3, h + 3);
          box("#1013182a", i * 128, j * 128, 128, 8);
        }
        box("#f2ede1", x - 2, y - 2, w + 4, h + 4);
        box("#242a2b", x, y, w, h);
        const lit = night && rand() > 0.55;
        const gradient = p.createLinearGradient(0, y, 0, y + h);
        gradient.addColorStop(
          0,
          lit ? "#fff8b1" : glass ? "#86acbb" : "#47616b",
        );
        gradient.addColorStop(1, lit ? "#ffa556" : "#121e28");
        p.fillStyle = gradient;
        p.fillRect(x + 3, y + 3, w - 6, h - 6);
        if (!glass && rand() > 0.3)
          box("#fcead04a", x + 4, y + 3, w * (rand() * 0.48), h - 7);
        box("#333c40", x + w / 2 - 1, y, 2, h);
        box("#30383c", x, y + h * 0.27, w, 2);
        box("#faf5e3", x - 4, y + h, w + 8, 3);
        box("#615f5866", i * 128, j * 128 + 123, 128, 5);
      }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    return new T.MeshStandardMaterial({
      map: t,
      vertexColors: true,
      side: T.DoubleSide,
      metalness: style === 2 ? 0.38 : 0,
      roughness: style === 2 ? 0.48 - 0.26 * shine : 0.83,
      emissiveMap: night ? t : null,
      emissive: night ? 0x55452b : 0,
    });
  }
  return {
    walls: Array.from({ length: 5 }, (_, i) => facade(i)),
    ground: grain("grass", [129, 139, 89], 36, 28),
    road: grain("asphalt", [74, 74, 72], 17, 0.14),
    roof: grain("concrete", [215, 207, 191], 19, 0.12),
    water: new T.MeshStandardMaterial({
      color: 0x396f74,
      metalness: 0.16,
      roughness: 0.58 - 0.32 * shine,
      side: T.DoubleSide,
    }),
  };
}
