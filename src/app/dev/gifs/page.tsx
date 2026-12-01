"use client";

// DEV ONLY: стенд GIF на сохранённых слоях (public/_dev_comp) — все размеры × сети, без генераций.
// Раскадровка — из уже закодированного GIF (ImageDecoder): видны палитра и реальная частота.
// ?f=live1|l01-layers&case=as|ru|short&net=google,net150,free&sizes=300x250,728x90
import { useEffect, useState } from "react";

import { apiJson } from "@/lib/api-client";
import { cleanTexts, gifKind, type LayerSource } from "@/lib/bannerLayers";
import type { SavedLayers } from "@/lib/bannerLayersRun";
import { GIF_NETWORKS, planGif, withLimit } from "@/lib/gifNetworks";
import { parseKb } from "@/lib/gifWeight";
import { buildGif, slidesOf } from "@/lib/gifRender";

const SIZES = ["300x250", "336x280", "300x600", "160x600", "120x600", "728x90", "970x90", "970x250", "468x60", "320x50", "320x100", "580x400", "1200x628", "1080x1080"];
const CASES: Record<string, Partial<LayerSource["opts"]["texts"]>> = {
  as: {},
  ru: { headline: "Крути колесо удачи и забирай приветственный бонус", offer: "+200% до 50 000 ₽ и 500 фриспинов", cta: "Забрать бонус" },
  cond: { headline: "Приветственный бонус", offer: "150% до 500 EUR", note: "Только на первый депозит · Кэшбэк 10% · Акция до 5 мая · 18+", cta: "Играть" },
  short: { headline: "", offer: "Фрибет 500 ₽", cta: "Сделать ставку" },
};

type Row = Record<string, string | number | boolean>;

/** Кадры готового GIF в моменты цикла: n штук поровну по времени. */
async function strip(bytes: Uint8Array, n: number) {
  const D = (window as unknown as { ImageDecoder: new (o: object) => { tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } }; decode: (o: object) => Promise<{ image: CanvasImageSource & { duration: number; displayWidth: number; displayHeight: number; close: () => void } }> } }).ImageDecoder;
  const d = new D({ data: bytes.slice().buffer, type: "image/gif" });
  await d.tracks.ready;
  const cnt = d.tracks.selectedTrack.frameCount;
  const at: number[] = [];
  let t = 0;
  const frames: HTMLCanvasElement[] = [];
  for (let i = 0; i < cnt; i++) {
    const { image } = await d.decode({ frameIndex: i });
    const c = document.createElement("canvas");
    c.width = image.displayWidth;
    c.height = image.displayHeight;
    c.getContext("2d")!.drawImage(image, 0, 0);
    at.push(t);
    t += image.duration / 1e6;
    image.close();
    frames.push(c);
  }
  const pick = Array.from({ length: n }, (_, k) => {
    const want = (k / n) * t;
    let i = 0;
    while (i + 1 < cnt && at[i + 1] <= want + 1e-3) i++;
    return { c: frames[i], t: want };
  });
  return { pick, total: t, cnt };
}

function sheet(rows: { label: string; pick: { c: HTMLCanvasElement; t: number }[] }[]) {
  const W = 1560;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = 5000;
  const g = c.getContext("2d")!;
  g.fillStyle = "#26262c";
  g.fillRect(0, 0, W, 5000);
  let y = 6;
  for (const r of rows) {
    g.font = "13px sans-serif";
    g.fillStyle = "#9ae6b4";
    g.fillText(r.label, 8, y + 12);
    y += 18;
    const { width: fw, height: fh } = r.pick[0].c;
    const cols = fw / fh > 3 ? 4 : 8;
    const k = Math.min(1, (W - 16) / cols / fw - 0.01, 300 / fh);
    r.pick.forEach((p, i) => {
      const x = 8 + (i % cols) * (fw * k + 5);
      const yy = y + Math.floor(i / cols) * (fh * k + 5);
      g.imageSmoothingQuality = "high";
      g.drawImage(p.c, x, yy, fw * k, fh * k);
    });
    y += Math.ceil(r.pick.length / cols) * (fh * k + 5) + 4;
  }
  const o = document.createElement("canvas");
  o.width = W;
  o.height = Math.min(5000, y);
  o.getContext("2d")!.drawImage(c, 0, 0);
  return o.toDataURL("image/jpeg", 0.88);
}

export default function Page() {
  const [log, setLog] = useState("…");
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    void (async () => {
      const q = new URLSearchParams(location.search);
      const f = q.get("f") ?? "live1";
      const s = await fetch(`/_dev_comp/${f}.json?t=${Date.now()}`).then((r) => r.json());
      const master = !!s.layers;
      const saved = s as SavedLayers;
      const all: Row[] = [];
      const tag = q.get("tag") ?? "gif";
      const nets = (q.get("net") ?? "google,net150,free").split(",");
      const cases = master ? ["as"] : (q.get("case") ?? "as").split(",");
      const sizes = q.get("sizes")?.split(",") ?? (master ? [`${s.w >= s.h ? 1200 : 1080}x${Math.round(((s.w >= s.h ? 1200 : 1080) * s.h) / s.w)}`, `600x${Math.round((600 * s.h) / s.w)}`] : SIZES);
      for (const cs of cases) {
        for (const netId of nets) {
          const net = withLimit(GIF_NETWORKS.find((n) => n.id === netId)!, parseKb(q.get("kb")));
          const sheetRows: { label: string; pick: { c: HTMLCanvasElement; t: number }[] }[] = [];
          for (const size of sizes) {
            const [w, h] = size.split("x").map(Number);
            let layers: LayerSource;
            if (master) layers = s.layers as LayerSource;
            else {
              const kind = gifKind(w, h);
              const art = cs === "as" ? (saved.art ?? []) : [];
              layers = {
                kind,
                plate: saved.bg![w >= h ? "wide" : "tall"]!,
                opts: {
                  texts: cleanTexts({ ...saved.texts!, ...CASES[cs] }),
                  accent: saved.accent ?? "#f5b324",
                  logoSrc: saved.logo?.src,
                  heroSrc: saved.hero?.src,
                  art: art.filter((p) => p.role !== "button"),
                  cta: art.find((p) => p.role === "button") ?? null,
                },
              };
            }
            let mode = planGif(net, { w, h, layered: true, slides: slidesOf(layers).length }).mode;
            const t0 = performance.now();
            try {
              const r = await buildGif({ net, w, h, layers, wantPlays: 0 });
              mode = r.mode;
              const st = await strip(r.bytes, w / h > 3 ? 8 : 8);
              const row = { cs, net: netId, size, mode, kb: Math.round(r.bytes.length / 1024), fps: r.fps, colors: r.colors, lossy: r.lossy, frames: st.cnt, sec: +st.total.toFixed(2), plays: r.plays, bad: r.checks.filter((x) => !x.ok).map((x) => x.label).join("; "), ms: Math.round(performance.now() - t0) };
              all.push(row);
              sheetRows.push({ label: `${size} ${mode} ${row.kb} КБ ${r.fps} fps ${r.colors} цв lossy ${r.lossy} ${st.cnt} кадров ${row.sec} с ${row.bad}`, pick: st.pick });
            } catch (e) {
              all.push({ cs, net: netId, size, mode, error: String(e) });
            }
            setRows([...all]);
            await new Promise((ok) => setTimeout(ok, 0));
          }
          if (sheetRows.length)
            await apiJson("/api/dev/comp", { method: "POST", body: JSON.stringify({ name: `${tag}-${f}-${cs}-${netId}.jpg`, dataUrl: sheet(sheetRows) }) });
        }
      }
      setLog("готово");
    })().catch((e) => setLog(String(e)));
  }, []);
  if (process.env.NODE_ENV === "production") return null;
  return (
    <main className="p-4">
      <p id="log">{log}</p>
      <pre id="rows">{rows.map((r) => Object.values(r).join(" ")).join("\n")}</pre>
    </main>
  );
}
