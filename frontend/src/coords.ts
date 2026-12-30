type Center = { lon: number; lat: number };
export const geo = (c: Center, x: number, y: number): [number, number] => [
  c.lon + x / 108500,
  c.lat - y / 111320,
];
export const local = (c: Center, lon: number, lat: number) => [
  (lon - c.lon) * 108500,
  (c.lat - lat) * 111320,
];
export const tint = (depth: number) =>
  depth > 0.3 ? "#624aff" : depth > 0.1 ? "#007bff" : "#00e9ff";
