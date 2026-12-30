export type Config = {
  anchor?: [number, number, number];
  google: boolean;
  local: boolean;
  engine: boolean;
  region: boolean;
  surface: boolean;
  aerial: boolean;
  survey: boolean;
  localCredit: string;
};
export const sources = {
  Photorealistic: {
    url: "/v1/3dtiles/root.json",
    label: "Google 3D Tiles · surface detail varies",
  },
  "Local tiles": {
    url: "/local-scene/tileset.json",
    label: "Imported 3D dataset",
  },
  "Regional satellite": {
    url: "/region/tileset.json",
    label: "Satellite · 10 m / pixel · terrain only",
  },
};
export type Provider = keyof typeof sources;
export function available(c: Config, consent: boolean): Provider[] {
  if (!c.engine) return [];
  const list: Provider[] = [];
  if (c.google && consent) list.push("Photorealistic");
  if (c.local) list.push("Local tiles");
  if (c.region) list.push("Regional satellite");
  return list;
}
export function best(c: Config, consent: boolean, failed: string[] = []) {
  const a = available(c, consent).filter((s) => !failed.includes(s));
  return (
    a.find((s) => s !== "Regional satellite") ||
    (c.aerial && !failed.includes("Satellite")
      ? "Satellite"
      : a[0] || "Architecture")
  );
}
export function budget(q: number) {
  return {
    mb: q < 1 ? 96 : q === 1 ? 160 : q === 1.5 ? 288 : 448,
    scale: q < 1 ? 0.75 : q === 1 ? 0.9 : q === 1.5 ? 1 : 1.12,
  };
}
