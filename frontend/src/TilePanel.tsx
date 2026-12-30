import React, { useEffect, useRef, useState } from "react";
export type Counts = {
  loaded: number;
  visible: number;
  frames: number;
  failed: number;
};
export const emptyCounts = { loaded: 0, visible: 0, frames: 0, failed: 0 };
export async function status() {
  const response = await fetch("/tiles/status", { cache: "no-store" });
  if (!response.ok) throw Error("Local diagnostics unavailable");
  return (await response.json()) as {
    configured: boolean;
    temporary: boolean;
    enabled: boolean;
    root: number | null;
    requests: number;
    content: number;
    errors: number;
    lastError: string | null;
  };
}
export function TilePanel({
  run,
  clear,
  counts,
  active,
}: {
  run: (key: boolean) => void;
  clear: (key: boolean) => void;
  counts: Counts;
  active: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [s, set] = useState<Awaited<ReturnType<typeof status>>>(),
    [error, warn] = useState("");
  useEffect(() => {
    let off = false;
    const poll = () =>
      status()
        .then((r) => {
          if (!off) set(r);
        })
        .catch(() => warn("Cannot reach local server"));
    poll();
    const interval = setInterval(poll, 1500);
    return () => {
      off = true;
      clearInterval(interval);
    };
  }, []);
  async function connect(remove = false) {
    const field = input.current!;
    const key = remove ? "" : field.value.trim();
    field.value = "";
    warn("");
    if (
      !remove &&
      (key || s?.configured) &&
      !confirm(
        "Stream Google Maps 3D Tiles in Bellandur? Google receives map requests. Usage may incur charges.",
      )
    )
      return;
    try {
      if (key || remove) {
        const response = await fetch("/tiles/credential", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key }),
        });
        if (!response.ok) throw Error((await response.json()).detail);
      }
      const next = await status();
      set(next);
      if (remove) clear(next.configured);
      else run(next.configured);
    } catch (e) {
      warn(String(e));
    }
  }
  return (
    <section className="tilePanel">
      <small>GOOGLE MAPS · LIVE TEST</small>
      <p>Bellandur · 12.928° N, 77.6758° E</p>
      <input
        aria-label="Google Maps API key"
        type="password"
        ref={input}
        autoComplete="off"
        spellCheck={false}
        placeholder={
          s?.configured ? "Key configured · replace" : "Google Maps API key"
        }
      />
      <p>
        New keys stay in server memory until cleared or stopped. Leave blank to
        use the configured key or check access without credentials.
      </p>
      <button disabled={!s?.enabled} onClick={() => connect()}>
        Test Bellandur
      </button>
      {s?.temporary && (
        <button onClick={() => connect(true)}>Clear session key</button>
      )}
      {s && !s.enabled && <p>Provider disabled locally.</p>}
      <p>
        {active === "Photorealistic"
          ? "Google selected"
          : "Current view · " + active}
      </p>
      <div>
        Google root HTTP <b>{s?.root ?? "—"}</b>
      </div>
      <div>
        Requests / geometry responses{" "}
        <b>
          {s?.requests ?? 0} / {s?.content ?? 0}
        </b>
      </div>
      <div>
        Loaded / visible tiles{" "}
        <b>
          {counts.loaded} / {counts.visible}
        </b>
      </div>
      <div>
        Frames with tiles <b>{counts.frames}</b>
      </div>
      <div>
        Network / renderer errors{" "}
        <b>
          {s?.errors ?? 0} / {counts.failed}
        </b>
      </div>
      <p role="status">
        {error ||
          s?.lastError ||
          "Detailed coverage requires visual confirmation."}
      </p>
      <a
        target="_blank"
        rel="noreferrer"
        href="https://console.cloud.google.com/apis/library/tile.googleapis.com"
      >
        Enable Map Tiles API ↗
      </a>{" "}
      ·
      <a
        target="_blank"
        rel="noreferrer"
        href="https://developers.google.com/maps/documentation/javascript/3d/coverage"
      >
        Google coverage map ↗
      </a>
    </section>
  );
}
