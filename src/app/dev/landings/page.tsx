"use client";

// DEV ONLY: стенд первого экрана «Лендинга из слоёв» на сохранённых слоях (public/_dev_comp) —
// без генераций. ?f=live1 — карточка с подложками всех форм; ?f=l01-layers — только мастер и
// вырезки; &draft=1 — сделать вид, что подложек форм нет;
// &save=1 — положить в /landing/layers; &game=wheel|slot — шапка игрового лендинга из
// надписей баннера (&char=1 — с персонажем, &text=1 — как без них). В production страницы нет.
import { useEffect, useState } from "react";

import { cleanTexts, gifKind, type LayerSource } from "@/lib/bannerLayers";
import type { SavedLayers } from "@/lib/bannerLayersRun";
import { buildLandingForms, buildLockup, heroForLanding, type FormLayers, type MainLayers } from "@/lib/landingForms";
import { idbSet } from "@/lib/idbStore";
import { defaultExtras } from "@/lib/landingKit";
import { buildLayeredHeroLanding, type HeroEffect, type HeroEntrance } from "@/lib/layeredHero";
import { buildSlotHtml } from "@/lib/slotExport";
import { buildWheelHtml } from "@/lib/wheelExport";

// Заглушка персонажа для проверки раскладки (&char=1): силуэт, не картинка ИИ.
const CHAR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><circle cx="150" cy="95" r="70" fill="#e9b26a"/><rect x="45" y="170" width="210" height="260" rx="90" fill="#7c3aed"/></svg>')}`;

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

export default function Page() {
  const [html, setHtml] = useState("");
  const [log, setLog] = useState("…");
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    void (async () => {
      const q = new URLSearchParams(location.search);
      const j = (await fetch(`/_dev_comp/${q.get("f") ?? "live1"}.json`).then((r) => r.json())) as SavedLayers & {
        layers?: LayerSource;
        w?: number;
        h?: number;
      };
      const draft = q.get("draft") === "1";
      let main: MainLayers;
      let layersOf: (k: "landscape" | "portrait") => Promise<FormLayers | null> = async () => null;
      if (j.layers) main = { w: j.w!, h: j.h!, kind: j.layers.kind, plate: j.layers.plate, opts: j.layers.opts };
      else {
        const texts = cleanTexts(j.texts!);
        const art = j.art ?? [];
        const img = await load(j.plates!.clean);
        const of = (k: "landscape" | "portrait"): FormLayers => ({
          plate: j.plates![k],
          texts,
          accent: j.accent ?? "#f5b324",
          art,
          logoSrc: j.logo?.src,
          faces: j.texts?.plateHeads?.[k],
        });
        const w = img.naturalWidth, h = img.naturalHeight;
        main = {
          w,
          h,
          kind: gifKind(w, h),
          plate: j.plates!.clean,
          opts: {
            texts,
            accent: j.accent ?? "#f5b324",
            split: true,
            slots: j.texts?.layout,
            logoSrc: j.logo?.src,
            logoBox: j.logo?.box,
            art: art.filter((p) => p.role !== "button"),
            cta: art.find((p) => p.role === "button") ?? null,
          },
        };
        if (!draft) layersOf = async (k) => of(k);
      }
      const game = q.get("game");
      if (game === "wheel" || game === "slot") {
        const lock = await buildLockup(main);
        const t0 = main.opts.texts;
        const x = defaultExtras("ru", "casino");
        x.look = { ...x.look, lockup: lock?.src, lockupBrand: lock?.brand, lockupOff: q.get("text") === "1" };
        // Как в приложении (saveLockup): есть вырезка персонажа — фон без него и персонаж слоем.
        const own = q.get("own") !== "0" && j.hero?.src && j.bg ? { bg: j.bg[main.w >= main.h ? "wide" : "tall"] ?? Object.values(j.bg)[0], hero: await heroForLanding(j.hero.src) } : null;
        const ch = own?.hero ?? (q.get("char") === "1" ? CHAR : "");
        const common = { extras: x, brand: t0.brand || "Brand", brandLogo: j.logo?.src ?? "", headline: t0.headline, accent: main.opts.accent, dark: true, ctaText: t0.cta || "SPIN", ctaUrl: "https://example.com", bgImage: own?.bg ?? main.plate, charLeft: ch, charRight: "" };
        const out = game === "wheel"
          ? buildWheelHtml({ ...common, prizes: [{ label: "€500" }, { label: "TRY AGAIN" }, { label: "50 FS" }, { label: "x2" }, { label: "100 FS" }, { label: "TRY AGAIN" }] })
          : buildSlotHtml({ ...common, symbols: [{ symbol: "🍒" }, { symbol: "7" }, { symbol: "💎" }, { symbol: "🔔" }], attempts: [""] });
        // &save=1 — черновиком в конструктор механики (/wheel, /slot).
        if (q.get("save") === "1")
          localStorage.setItem(game === "wheel" ? "dw_wheel_draft" : "dw_slot_draft", JSON.stringify({ extras: x, brand: common.brand, brandLogo: common.brandLogo, headline: common.headline, accent: common.accent, ctaText: common.ctaText, bgImage: common.bgImage }));
        setHtml(out);
        setLog(`${game} · ${lock ? "блок надписей" : "без блока"}${lock?.brand ? " + лого" : ""} · ${(out.length / 1048576).toFixed(1)} МБ`);
        return;
      }
      const forms = await buildLandingForms(main, layersOf);
      const t = main.opts.texts;
      if (q.get("save") === "1")
        await idbSet("dw:layeredLanding", { forms, main, texts: t, accent: main.opts.accent, brand: t.brand ?? "", language: "ru", vertical: "casino", at: Date.now() });
      const out = buildLayeredHeroLanding({
        forms,
        texts: { headline: t.headline, offer: t.offer, cta: t.cta },
        entrance: (q.get("e") ?? "drop") as HeroEntrance,
        effect: (q.get("fx") ?? "casino") as HeroEffect,
        accent: main.opts.accent,
        extras: defaultExtras("ru", "casino"),
        ctaUrl: "https://example.com",
        kind: "casino",
        title: t.brand || "Promo",
      });
      setHtml(out);
      setLog(
        `${main.w}×${main.h} · ${Object.entries(forms).map(([k, f]) => `${k}${f.draft ? " (черновой фон)" : ""}: ${f.items.length}`).join(" · ")} · ${(out.length / 1048576).toFixed(1)} МБ`,
      );
    })().catch((e) => setLog(String(e)));
  }, []);
  if (process.env.NODE_ENV === "production") return null;
  return (
    <main className="fixed inset-0 z-[999] bg-black">
      <p id="log" className="sr-only">{log}</p>
      {html ? <iframe title="landing" srcDoc={html} className="block h-full w-full border-0" /> : null}
    </main>
  );
}
