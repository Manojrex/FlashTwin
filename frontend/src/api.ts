export const defaults = {
  name: "Heavy rain",
  rain: 70,
  minutes: 60,
  duration: 90,
  curve: "Uniform",
  capacity: 12,
  blockage: 10,
  impervious: 70,
  saturation: 30,
  infiltration: 10,
  initial: 0,
  inflow: 0,
  pump: 0,
  line: 0,
  barrier: 0,
  lake: false,
  lakeArea: 100000,
  lakeLevel: 1,
  crest: 1.2,
  outlet: 1,
  target: 528,
  grid: 32,
};
export type Scenario = typeof defaults;
export type Frame = {
  lakeLevel: number | null;
  depth: number[];
  extent: number;
  minute: number;
  volume: number;
  maximum: number;
};
export type Run = {
  terrain?: { id: string };
  reservoir?: Record<string, number>;
  id: string;
  s: Scenario;
  frames: Frame[];
  peak: number[];
  impacts: number[];
  counts: Record<string, number>;
  arrival: number[];
  duration: number[];
  balance: Record<string, number>;
  dataset: string;
  seconds: number;
  started: number;
};
export type Entry = {
  id: string;
  kind: string;
  time: number;
  name: string;
  value: number;
  unit: string;
  source: string;
  parent: string;
  lat: number;
  lon: number;
  s: Scenario;
  counts: Run["counts"];
  maximum: number;
  stored: number;
  dataset: string;
};
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/" + url,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!r.ok) {
    const m = await r.text();
    throw Error(m.slice(0, 220));
  }
  return r.json();
}
export function compute(
  city: string,
  s: Scenario,
  onProgress: (p: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const ws = new WebSocket("ws://" + location.host + "/simulate/" + city);
    ws.onopen = () => ws.send(JSON.stringify(s));
    ws.onmessage = (e) => {
      const a = JSON.parse(e.data);
      if (a.error) reject(Error(a.error));
      else if (a.id) resolve(a.id);
      else onProgress(a.progress);
    };
    ws.onclose = () => reject(Error("Connection closed. Check run history."));
  });
}
export const presets: Record<string, Partial<Scenario>> = {
  "Normal rain": { rain: 5 },
  "Moderate rain": { rain: 25 },
  "Heavy rain": {},
  "Extreme rain": { rain: 140 },
  Cloudburst: { rain: 240, minutes: 15 },
  "Blocked drainage": { blockage: 80 },
  "Overflow proxy": { inflow: 5, lake: true, lakeLevel: 1.18 },
  "Pump failure": { pump: 0, inflow: 2 },
  "Drainage failure": { capacity: 0 },
  "Urban waterlogging": { initial: 40, impervious: 95 },
  "Combined extreme": { rain: 200, inflow: 4, blockage: 95 },
};
export const fmt = (v: number) =>
  v.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const date = (t: number) => new Date(t * 1000).toLocaleString();
