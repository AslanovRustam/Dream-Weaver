"use client";

// DEV ONLY: стенд композиций пересборки мастера по слоям (раздел «Баннеры»).
// Для каждого случая: мастер под заданную композицию → чистая копия → надписи кодом
// (вариант по местам мастера и стандартный) → оценка. Всё сохраняется в
// public/_dev_comp, «Пересобрать раскладку» перерисовывает из сохранённого без
// генерации — для подбора правил раскладки. В production страницы нет.
import { useEffect, useState } from "react";

import { apiJson } from "@/lib/api-client";
import { gifKind, renderBanner, type LayerSource } from "@/lib/bannerLayers";
import { cleanCopy, masterLayers } from "@/lib/bannerLayersRun";
import { cutMaster, hintsFromSlots, type CutPiece } from "@/lib/masterCut";
import { prepareLogo } from "@/lib/imageCompress";
import { generateImage, type GeneratePayload } from "@/lib/imageGen";
import { logoPiece, stripLogo } from "@/lib/logoCanvas";
import type { LogoLayer } from "@/lib/logoLayer";

type Case = {
  id: string;
  title: string;
  ratio: string;
  preset: string;
  /** Композиция — указание модели, где текст и где герой. */
  layout: string;
  headline: string;
  cta: string;
  extra?: Partial<GeneratePayload>;
  /** Логотип «загружен» — SVG, проходит ту же подготовку, что и файл пользователя. */
  logo?: string;
};

const svg = (w: number, h: number, body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
const LOGOS = {
  dark: svg(1000, 240, `<g fill="#1b1430"><path d="M20 190 L40 60 L90 130 L130 40 L170 130 L220 60 L240 190Z"/><rect x="20" y="200" width="220" height="24" rx="8"/><text x="280" y="185" font-family="Georgia" font-weight="700" font-size="165">Norvik</text></g>`),
  white: svg(1000, 240, `<g fill="#ffffff"><circle cx="120" cy="120" r="100" fill="none" stroke="#fff" stroke-width="22"/><path d="M80 150 L120 60 L160 150Z"/><text x="260" y="180" font-family="Arial" font-weight="900" font-size="160">ASTRIA</text></g>`),
  mark: svg(600, 600, `<circle cx="300" cy="300" r="280" fill="#e11d48"/><path d="M300 90 L350 240 L510 240 L380 335 L430 490 L300 395 L170 490 L220 335 L90 240 L250 240Z" fill="#fde047"/>`),
  full: svg(1200, 300, `<rect x="20" y="40" width="220" height="220" rx="50" fill="#16a34a"/><path d="M80 150 L120 200 L190 100" stroke="#fff" stroke-width="30" fill="none"/><text x="270" y="170" font-family="Arial" font-weight="900" font-size="130" fill="#facc15">BetLuma</text><text x="275" y="250" font-family="Arial" font-size="60" fill="#e5e7eb">sports &amp; casino</text>`),
};

const CASES: Case[] = [
  { id: "c01", title: "16:9 · текст колонкой слева, слот справа", ratio: "16:9", preset: "preset2", layout: "Text block as a vertical column on the LEFT third (logo, headline, offer, button stacked); the slot machine hero on the RIGHT two thirds.", headline: "MEGA SPIN WEEK", cta: "Play now", extra: { slot_name: "Golden Reels", banner_text: "+150% UP TO €500" } },
  { id: "c02", title: "16:9 · герой слева, текст колонкой справа", ratio: "16:9", preset: "preset45", layout: "Mascot hero on the LEFT half; all text stacked as a column on the RIGHT side.", headline: "+200% WELCOME BONUS", cta: "Claim bonus" },
  { id: "c03", title: "16:9 · текст горизонтальной полосой сверху", ratio: "16:9", preset: "preset3", layout: "Wide horizontal headline band across the TOP of the banner; the scene and hero below, centered; button at the bottom center.", headline: "WEEKEND TOURNAMENT €10 000", cta: "Join", extra: { event_text: "Weekend Tournament" } },
  { id: "c04", title: "16:9 · герой по центру, текст полосой снизу", ratio: "16:9", preset: "preset94", layout: "Big central hero object in the middle; headline and offer as a wide horizontal band along the BOTTOM; button on the bottom right.", headline: "200% NEON BONUS", cta: "Get bonus" },
  { id: "c05", title: "1:1 · заголовок сверху, герой ниже, кнопка внизу", ratio: "1:1", preset: "preset45", layout: "Headline across the TOP; hero in the middle; offer and button at the BOTTOM.", headline: "250 FREE SPINS", cta: "Spin" },
  { id: "c06", title: "1:1 · герой слева, текст справа", ratio: "1:1", preset: "preset1", layout: "Phone with the casino app held on the LEFT; text column on the RIGHT half.", headline: "CASINO IN YOUR POCKET", cta: "Download" },
  { id: "c07", title: "9:16 · текст сверху, герой посередине, кнопка снизу", ratio: "9:16", preset: "preset94", layout: "Tall story format: headline and offer at the TOP, hero object in the middle, button at the BOTTOM.", headline: "+300% FIRST DEPOSIT", cta: "Play" },
  { id: "c08", title: "9:16 · герой сверху, текст в нижней половине", ratio: "9:16", preset: "preset45", layout: "Tall story format: mascot hero in the UPPER half; headline, offer and button stacked in the LOWER half.", headline: "DAILY CASHBACK 15%", cta: "Get cashback" },
  { id: "c09", title: "4:5 · текст блоком сверху, слот снизу", ratio: "4:5", preset: "preset2", layout: "Headline block in the UPPER third; slot reels object in the lower two thirds; button overlapping the bottom edge area.", headline: "JACKPOT HUNT", cta: "Play now", extra: { slot_name: "Pharaoh Gold", banner_text: "JACKPOT €50 000" } },
  { id: "c10", title: "3:2 · два бойца по краям, текст по центру", ratio: "3:2", preset: "preset5", layout: "Two fighters facing each other at the LEFT and RIGHT edges; headline, odds and button in a narrow CENTER column between them.", headline: "FIGHT NIGHT", cta: "Bet now", extra: { banner_text: "ODDS x2.5" } },
  // Логотип из файла: тёмный, белый, только знак, знак с надписью.
  { id: "l01", title: "Лого тёмное · 16:9, слот справа", ratio: "16:9", preset: "preset2", logo: LOGOS.dark, layout: "Text block as a column on the LEFT third; the slot machine hero on the RIGHT.", headline: "MEGA SPIN WEEK", cta: "Play now", extra: { slot_name: "Golden Reels", banner_text: "+150% UP TO €500", brand_name: "Norvik" } },
  { id: "l02", title: "Лого белое · 1:1, маскот", ratio: "1:1", preset: "preset45", logo: LOGOS.white, layout: "Headline across the TOP; hero in the middle; button at the BOTTOM.", headline: "250 FREE SPINS", cta: "Spin", extra: { brand_name: "Astria" } },
  { id: "l03", title: "Только знак · 9:16", ratio: "9:16", preset: "preset94", logo: LOGOS.mark, layout: "Tall story format: headline at the TOP, hero object in the middle, button at the BOTTOM.", headline: "+300% FIRST DEPOSIT", cta: "Play", extra: { brand_name: "Redstar" } },
  { id: "l04", title: "Знак с надписью · 3:2, спорт", ratio: "3:2", preset: "preset5", logo: LOGOS.full, layout: "Two fighters facing each other at the LEFT and RIGHT edges; headline and button in the CENTER.", headline: "FIGHT NIGHT", cta: "Bet now", extra: { banner_text: "ODDS x2.5", brand_name: "BetLuma" } },
];

/** clean — чистая копия мастера (у старых прогонов это layers.plate). */
type Saved = { master: string; w: number; h: number; layers: LayerSource; clean?: string; cardId?: string; logo?: { src: string; layer: LogoLayer } };
type Result = { status: string; master?: string; renders?: string[]; scores?: number[]; issues?: string[][]; pick?: number; error?: string };

const sizeOf = (ratio: string) => {
  const [rw, rh] = ratio.split(":").map(Number);
  const r = rw / rh;
  return { w: Math.round(r >= 1 ? 1536 : 1536 * r), h: Math.round(r >= 1 ? 1536 / r : 1536) };
};

async function toDataUrl(src: string): Promise<string> {
  if (src.startsWith("data:")) return src;
  const r = await apiJson<{ dataUrl: string }>("/api/fetch-master", { method: "POST", body: JSON.stringify({ url: src }) });
  return r.dataUrl;
}
async function shrink(src: string): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = 640 / Math.max(img.naturalWidth, img.naturalHeight);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}
const save = (name: string, body: { data?: unknown; dataUrl?: string }) =>
  apiJson("/api/dev/comp", { method: "POST", body: JSON.stringify({ name, ...body }) });

const baseOf = (c: Case): GeneratePayload => ({
  preset_id: c.preset,
  resize_mode: "layers",
  button_text: c.cta,
  banner_text: c.headline,
  prompt: `COMPOSITION (must follow): ${c.layout}`,
  model: "openai/gpt-5.4-image-2",
  aspect_ratio: c.ratio,
  ad_texts_enabled: true,
  person_enabled: false,
  person_gender: null,
  brand_name: "Lucky Crown",
  language: "en",
  banner_text_enabled: true,
  button_text_enabled: true,
  quality: "medium",
  ...c.extra,
});

/** Вырезанные слои на шахматке с подписью роли — видно, что именно отделилось. */
async function piecesSheet(w: number, h: number, pieces: CutPiece[]): Promise<string> {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const q = Math.round(Math.max(w, h) / 48);
  for (let y = 0; y < h; y += q) for (let x = 0; x < w; x += q) {
    g.fillStyle = ((x + y) / q) % 2 ? "#3a3a44" : "#2a2a32";
    g.fillRect(x, y, q, q);
  }
  for (const p of pieces) {
    const img = new Image();
    img.src = p.src;
    await img.decode();
    const b = { x: p.box.x * w, y: p.box.y * h, w: p.box.w * w, h: p.box.h * h };
    g.drawImage(img, b.x, b.y, b.w, b.h);
    g.strokeStyle = "#22d3ee";
    g.lineWidth = 3;
    g.strokeRect(b.x, b.y, b.w, b.h);
    g.font = `700 ${Math.round(Math.max(w, h) / 45)}px sans-serif`;
    g.fillStyle = "#22d3ee";
    g.fillText(p.role, b.x + 4, Math.max(28, b.y - 6));
  }
  return c.toDataURL("image/jpeg", 0.88);
}

/** Логотип из файла на мелких форматах: подложка — чистая копия, без генераций. */
async function smallSheet(clean: string, src: string, opts: LayerSource["opts"]): Promise<string> {
  const c = document.createElement("canvas");
  c.width = 1100;
  c.height = 760;
  const g = c.getContext("2d")!;
  g.fillStyle = "#26262c";
  g.fillRect(0, 0, c.width, c.height);
  for (const [w, h, x, y] of [[728, 90, 20, 20], [320, 50, 20, 130], [468, 60, 360, 130], [300, 250, 20, 210], [336, 280, 340, 210], [160, 600, 780, 130], [120, 240, 960, 130], [320, 100, 20, 520]] as const) {
    const url = await renderBanner(w, h, gifKind(w, h), clean, { texts: opts.texts, accent: opts.accent, logoSrc: src });
    const img = new Image();
    img.src = url;
    await img.decode();
    g.drawImage(img, x, y, w, h);
  }
  return c.toDataURL("image/jpeg", 0.92);
}

/** Пересборка вырезками из мастера + подложка без надписей + сами слои; оценка — пересборки. */
async function layoutAndJudge(c: Case, s: Saved, fresh = false): Promise<Result> {
  const { w, h, layers } = s;
  const slots = layers.opts.slots;
  // Логотип из файла снимаем с мастера и ставим отдельным слоем.
  const bare = await stripLogo(s.master, s.logo?.layer);
  const cutBy = (clean: string) => cutMaster(bare, clean, w, h, hintsFromSlots(slots), slots?.faces ?? []);
  let cut = await cutBy(s.clean ?? layers.plate);
  // Копия разошлась с мастером (или запрошена новая) — новая копия-ластик, сохраняем в прогон.
  if (!cut || fresh) {
    s.clean = await toDataUrl(await cleanCopy(bare, baseOf(c), c.ratio));
    await save(`${c.id}-layers.json`, { data: s });
    cut = await cutBy(s.clean);
  }
  if (!cut) throw new Error("нечего вырезать");
  if (s.logo)
    cut.pieces.push({ ...(await logoPiece(s.logo.src, s.logo.layer.box, s.logo.layer.treat, w, h)), role: "brand", text: "" });
  const opts: LayerSource["opts"] = {
    texts: layers.opts.texts,
    accent: layers.opts.accent,
    split: true,
    slots,
    pieces: cut.pieces.map(({ box, role }) => ({ box, role })),
    pieceSrc: cut.pieces.map((p) => p.src),
  };
  const renders = [await renderBanner(w, h, layers.kind, cut.plate, opts), cut.plate, await piecesSheet(w, h, cut.pieces)];
  if (s.logo) renders.push(await smallSheet(s.clean ?? layers.plate, s.logo.src, layers.opts));
  const scores: number[] | undefined = undefined;
  const issues: string[][] | undefined = undefined;
  await Promise.all(renders.map((d, i) => save(`${c.id}-v${i}.jpg`, { dataUrl: d })));
  await save(`${c.id}-result.json`, { data: { scores, issues, pick: 0 } });
  return { status: "done", master: s.master, renders, scores, issues, pick: 0 };
}

export default function CompositionsPage() {
  const [res, setRes] = useState<Record<string, Result>>({});
  const set = (id: string, r: Partial<Result>) => setRes((p) => ({ ...p, [id]: { ...p[id], ...r } as Result }));

  // Уже прогнанные — показываем сохранённое.
  useEffect(() => {
    void (async () => {
      const { files } = await apiJson<{ files: string[] }>("/api/dev/comp").catch(() => ({ files: [] as string[] }));
      for (const c of CASES) {
        if (!files.includes(`${c.id}-master.jpg`)) continue;
        const renders = files.filter((f) => f.startsWith(`${c.id}-v`)).sort().map((f) => `/_dev_comp/${f}?t=${Date.now()}`);
        const meta = files.includes(`${c.id}-result.json`)
          ? await fetch(`/_dev_comp/${c.id}-result.json?t=${Date.now()}`).then((r) => r.json()).catch(() => ({}))
          : {};
        set(c.id, { status: "done", master: `/_dev_comp/${c.id}-master.jpg`, renders, ...meta });
      }
    })();
  }, []);

  const run = async (c: Case) => {
    try {
      set(c.id, { status: "мастер…", error: undefined });
      const { w, h } = sizeOf(c.ratio);
      const logo = c.logo ? await prepareLogo(c.logo) : "";
      const base = { ...baseOf(c), brand_logo: logo };
      const g = await generateImage(base);
      const master = await toDataUrl(g.image);
      await save(`${c.id}-master.jpg`, { dataUrl: master });
      set(c.id, { status: "слои…", master });
      const plates = new Map<string, string>();
      const epoch = Date.now();
      const layers = await masterLayers({ w, h }, c.ratio, {
        master,
        base: { ...base, card_id: g.card_id ?? undefined, logo_layer: g.logo_layer ?? null },
        plates,
        epoch,
        cardId: g.card_id ?? undefined,
      });
      const s: Saved = { master, w, h, layers, clean: plates.get(`${epoch}|plate|clean`), cardId: g.card_id ?? undefined, logo: logo && g.logo_layer ? { src: logo, layer: g.logo_layer } : undefined };
      await save(`${c.id}-layers.json`, { data: s });
      set(c.id, await layoutAndJudge(c, s));
    } catch (e) {
      set(c.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  };

  /** Без генерации: та же подложка и надписи, раскладка — текущим кодом. */
  const relayout = async (c: Case, fresh = false) => {
    try {
      set(c.id, { status: "раскладка…" });
      const s = (await fetch(`/_dev_comp/${c.id}-layers.json?t=${Date.now()}`).then((r) => r.json())) as Saved;
      set(c.id, await layoutAndJudge(c, s, fresh));
    } catch (e) {
      set(c.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  };

  const all = async (fn: (c: Case) => Promise<void>, onlyMissing = false) => {
    const list = CASES.filter((c) => !onlyMissing || res[c.id]?.status !== "done");
    // По 3 параллельно — генерация долгая.
    let i = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (i < list.length) await fn(list[i++]);
    }));
  };

  if (process.env.NODE_ENV === "production") return null;
  return (
    <main className="mx-auto max-w-[1500px] space-y-6 p-6 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Стенд композиций</h1>
        <button className="rounded bg-primary px-3 py-1.5 text-primary-foreground" onClick={() => all(run, true)}>Прогнать недостающие</button>
        <button className="rounded border px-3 py-1.5" onClick={() => all((c) => relayout(c))}>Пересобрать раскладку у всех</button>
        <button className="rounded border px-3 py-1.5" onClick={() => all((c) => relayout(c, true))}>Новая чистая копия у всех</button>
      </div>
      {CASES.map((c, n) => {
        const r = res[c.id];
        return (
          <section key={c.id} id={c.id} className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-3">
              <b className="text-base">{n + 1}. {c.title}</b>
              <span className="text-muted-foreground">{r?.status ?? "не прогнан"}{r?.error ? ` — ${r.error}` : ""}</span>
              <button className="rounded border px-2 py-1" onClick={() => run(c)}>Прогнать</button>
              {r?.status === "done" ? <button className="rounded border px-2 py-1" onClick={() => relayout(c)}>Пересобрать раскладку</button> : null}
              <button className="rounded border px-2 py-1" onClick={() => relayout(c, true)}>Новая копия</button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[r?.master, ...(r?.renders ?? [])].map((src, i) =>
                src ? (
                  <figure key={i} className="space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className={`w-full rounded ${i > 0 && r?.pick === i - 1 ? "ring-4 ring-primary" : ""}`} />
                    <figcaption className="text-xs text-muted-foreground">
                      {["мастер", `пересборка${r?.scores?.[0] !== undefined ? ` · ${r.scores[0]}/10` : ""}`, "подложка без надписей", "вырезанные слои", "логотип на мелких форматах"][i]}
                      {i > 0 && r?.issues?.[i - 1] ? <span className="block">{r.issues[i - 1].join(" · ")}</span> : null}
                    </figcaption>
                  </figure>
                ) : null,
              )}
            </div>
          </section>
        );
      })}
    </main>
  );
}
