"use client";

// DEV ONLY: стенд раскладки по слоям на сохранённых слоях карточки (public/_dev_comp/live1.json) —
// все формы статики и GIF разом, без генераций. В production страницы нет.
import { useEffect, useState } from "react";

import { apiJson } from "@/lib/api-client";
import { capBand, cleanTexts, gifKind, plateForm, prepareBanner, renderBanner, SLIDE_S, type ArtBlock, type LayerSource } from "@/lib/bannerLayers";
import type { SavedLayers } from "@/lib/bannerLayersRun";

const SIZES: [number, number][] = [
  [728, 90], [970, 90], [468, 60], [234, 60], [320, 50], [320, 100], [970, 250],
  [300, 250], [336, 280], [250, 250], [1080, 1080], [580, 400], [1200, 628], [1280, 720],
  [160, 600], [120, 600], [300, 600], [300, 1050], [240, 320], [240, 400], [320, 480], [1080, 1350], [1080, 1440], [1080, 1920],
];
const CASES: [string, Partial<LayerSource["opts"]["texts"]>][] = [
  ["as", {}],
  ["ru", { headline: "Крути колесо удачи и забирай приветственный бонус", offer: "+200% до 50 000 ₽ и 500 фриспинов", cta: "Забрать бонус" }],
  ["short", { headline: "", offer: "Фрибет 500 ₽", cta: "Сделать ставку" }],
  // Бренд из ТЗ без файла логотипа + обязательные условия.
  ["kz", { headline: "Бонус новичка", offer: "150% до 500 000 ₸ + 100 фриспинов", cta: "Забрать бонус", brand: "Vavada", note: "На первый депозит от 5 000 ₸. Вейджер x35 · 18+" }],
];

async function sheet(tiles: { src: string; w: number; h: number; label: string }[]) {
  const W = 1500;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = 4000;
  const g = c.getContext("2d")!;
  g.fillStyle = "#26262c";
  g.fillRect(0, 0, W, 4000);
  g.font = "13px sans-serif";
  let x = 8, y = 8, row = 0;
  for (const t of tiles) {
    const k = Math.min(1, 360 / t.h, 970 / t.w);
    const w = Math.round(t.w * k), h = Math.round(t.h * k);
    if (x + w > W - 8) [x, y, row] = [8, y + row + 30, 0];
    const img = new Image();
    // Не decode(): в скрытой вкладке он может не ответить.
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = no;
      img.src = t.src;
    });
    g.imageSmoothingQuality = "high";
    g.drawImage(img, x, y + 16, w, h);
    g.fillStyle = "#9ae6b4";
    g.fillText(t.label, x, y + 11);
    x += w + 12;
    row = Math.max(row, h + 16);
  }
  const o = document.createElement("canvas");
  o.width = W;
  o.height = Math.min(4000, y + row + 10);
  o.getContext("2d")!.drawImage(c, 0, 0);
  return o.toDataURL("image/jpeg", 0.9);
}

export default function Page() {
  const [log, setLog] = useState("…");
  const [imgs, setImgs] = useState<string[]>([]);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    void (async () => {
      const q = new URLSearchParams(location.search);
      // ?card=<id> — слои карточки из Истории (свой аккаунт), иначе сохранённый файл стенда.
      const card = q.get("card");
      const s = card
        ? (await apiJson<{ layers: SavedLayers }>(`/api/history/${card}/layers`)).layers
        : ((await fetch(`/_dev_comp/${q.get("f") ?? "live1"}.json?t=${Date.now()}`).then((r) => r.json())) as SavedLayers);
      const faces = s.texts?.plateHeads;
      setLog(`подложки: ${Object.keys(s.plates ?? {}).join(", ") || "нет"}; лист надписей: ${s.art?.length ?? 0}; лица: ${JSON.stringify(faces ?? null)}`);
      // ?art=1 — лист слов-картинок карточки (рамки и подписи), чтобы видеть их поля.
      if (q.get("art") && s.art?.length) {
        const caps = await Promise.all(s.art.map(async (p) => { const i = new Image(); i.src = p.src; await i.decode(); return capBand(i).map((v) => v.toFixed(2)).join("–"); }));
        const url = await sheet(s.art.map((p, i) => ({ src: p.src, w: p.w, h: p.h, label: `${p.text} ${p.w}×${p.h} ${p.role ?? ""} cap ${caps[i]}` })));
        await apiJson("/api/dev/comp", { method: "POST", body: JSON.stringify({ name: `stand-art.jpg`, dataUrl: url }) });
      }
      const only = q.get("case") ?? (card ? "as" : null);
      const out: string[] = [];
      for (const [name, over] of CASES) {
        if (only && only !== name) continue;
        const texts = cleanTexts({ ...s.texts!, ...over });
        const art = name === "as" ? (s.art ?? []) : [];
        const tag = card ? `card-${card.slice(0, 8)}` : name;
        const opts = (bg: boolean, kind: string): LayerSource["opts"] => ({
          texts,
          accent: s.accent ?? "#f5b324",
          logoSrc: name === "kz" ? undefined : s.logo?.src,
          // ?hero=1 — персонаж отдельным слоем и в статике (слои NB3: чистый фон + вырезка).
          heroSrc: bg || q.get("hero") ? s.hero?.src : undefined,
          plateFaces: bg ? undefined : faces?.[kind as never],
          art: art.filter((p) => p.role !== "button"),
          cta: art.find((p) => p.role === "button") ?? null,
          // Надписи модели целыми блоками (слои NB3) — на место своих строк.
          blocks: name === "as" ? (s as SavedLayers & { blocks?: ArtBlock[] }).blocks : undefined,
        });
        const st = [], gif = [], sl = [];
        // ?sizes=160x90,300x50 — только эти размеры (смотреть группу, не весь лист).
        const pick = q.get("sizes")?.split(",").map((x) => x.split("x").map(Number) as [number, number]);
        for (const [w, h] of pick ?? SIZES) {
          const kind = gifKind(w, h);
          const label = `${w}×${h} ${kind}`;
          // Подложки нет (карточка не делала эту форму) — размер пропускаем.
          const plate = s.plates?.[plateForm(kind)];
          if (!plate) continue;
          st.push({ src: await renderBanner(w, h, kind, plate, opts(false, plateForm(kind))), w, h, label });
          // У карточки без GIF фонов для GIF нет — только статика.
          if (!s.bg) continue;
          const p = await prepareBanner(w, h, kind, s.bg[w >= h ? "wide" : "tall"], opts(true, kind));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d")!;
          p.draw(g);
          gif.push({ src: c.toDataURL("image/jpeg", 0.9), w, h, label });
          if (Math.max(w, h) <= 728 || h === 250)
            for (let i = 0; i < p.slides.length; i++) {
              p.draw(g, i * SLIDE_S + SLIDE_S * 0.7, "slides");
              sl.push({ src: c.toDataURL("image/jpeg", 0.9), w, h, label: `${label} ${p.slides[i]}` });
            }
        }
        for (const [k, t] of [["static", st], ["gif", gif], ["slides", sl]] as const) {
          const url = await sheet(t);
          out.push(url);
          await apiJson("/api/dev/comp", { method: "POST", body: JSON.stringify({ name: `stand-${tag}-${k}.jpg`, dataUrl: url }) });
          setImgs([...out]);
        }
      }
      setLog((l) => `${l} · готово`);
    })().catch((e) => setLog(String(e)));
  }, []);
  if (process.env.NODE_ENV === "production") return null;
  return (
    <main className="p-4">
      <p id="log">{log}</p>
      {imgs.map((s, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={s} alt="" />
      ))}
    </main>
  );
}
