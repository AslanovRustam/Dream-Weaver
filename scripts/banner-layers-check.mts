// Тонкие форматы баннеров: раскладка слоями (src/lib/bannerLayers.ts).
//
//   npx tsx scripts/banner-layers-check.mts
//
// Для всех размеров каталога, которые собираются слоями, и для коротких/длинных
// текстов проверяем раскладку без браузера (ширина строки — оценка по числу знаков):
// всё внутри баннера, кнопка есть и не наезжает на текст, текст не мельче 7 px,
// оффер виден. Сама отрисовка на canvas — в браузере, тут не нужна.

import { BANNER_SIZE_GROUPS } from "../src/lib/bannerSizes";
import { softenHeroCuts } from "../src/lib/heroEdge";
import { bandsFromAlpha, dropCrumbs, sameWord, sheetTokens } from "../src/lib/textArt";
import { cleanTexts, offerRows, PLATES, plateForm, wrapUnits, compactOffer, gifKind, layerKind, layoutBanner, bannerSlides, type BannerTexts, type Box, type Measure, type Op } from "../src/lib/bannerLayers";
import { isMicroStrip } from "../src/lib/bannerPoster";

// Оценка ширины: Unbounded 900 широкий (~0.78 em на знак в верхнем регистре), Manrope 800 — ~0.6 em.
const measure: Measure = (t, f) => {
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(f)![1]);
  const k = f.includes("Unbounded") ? 0.78 : 0.6;
  return [...t].length * size * k;
};

const TEXTS = [
  { headline: "Крути колесо", offer: "+200% и 500 FS", cta: "Играть" },
  { headline: "Крути колесо удачи и забирай приветственный бонус", offer: "+200% до 50 000 ₽ и 500 фриспинов", cta: "Забрать бонус" },
  { headline: "", offer: "Фрибет 500 ₽", cta: "Сделать ставку" },
  // Оффер мастера, склеенный из четырёх надписей, — после чистки.
  cleanTexts({ headline: "WELCOME BONUS", offer: "150% UP TO 500 EUR 150% bonus on first deposit 500 maximum bonus available", cta: "Play" }),
];

const sizes = BANNER_SIZE_GROUPS.flatMap((g) => g.sizes).filter((s) => layerKind(s.w, s.h));
const must = ["728x90", "970x90", "468x60", "320x50", "160x600", "120x600", "300x1050"];
let pass = 0;
const fails: string[] = [];
const ok = (c: boolean, m: string) => (c ? pass++ : fails.push(m));

for (const k of must) ok(sizes.some((s) => `${s.w}x${s.h}` === k), `${k} нет в каталоге слоёв`);

const inside = (b: Box, w: number, h: number) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= w + 0.5 && b.y + b.h <= h + 0.5;
const textBox = (op: Extract<Op, { kind: "text" }>): Box => {
  const tw = Math.min(measure(op.text, op.font), op.maxW);
  const x = op.align === "center" ? op.x - tw / 2 : op.align === "right" ? op.x - tw : op.x;
  return { x, y: op.y - op.size / 2, w: tw, h: op.size };
};
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// GIF собирается слоями для любого размера: квадрат, горизонталь, портрет — те же проверки.
const gifSizes = [[300, 250], [336, 280], [250, 250], [200, 200], [300, 600], [240, 400], [580, 400], [970, 250], [1200, 628], [1080, 1080], [1080, 1350], [1080, 1920], [320, 100], [320, 480]].map(([w, h]) => ({ w, h }));
for (const s of [...sizes, ...gifSizes]) {
  const kind = gifKind(s.w, s.h);
  for (const [ti, texts] of TEXTS.entries()) {
    for (const [logo, ctaArt] of [[null, null], [{ w: 300, h: 100 }, null], [null, { w: 460, h: 130 }]] as const) {
      const name = `${s.w}×${s.h} (${kind}) тексты#${ti}${logo ? " +лого" : ""}${ctaArt ? " +кнопка-ассет" : ""}`;
      const ops = layoutBanner(s.w, s.h, kind, { texts, accent: "#f5b324", logo, ctaArt }, measure);
      const btn = ops.find((o) => o.kind === "button") as Extract<Op, { kind: "button" }> | undefined;
      const txt = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text");
      ok(!!btn || isMicroStrip(s), `${name}: нет кнопки`);
      for (const o of ops) if (o.kind !== "text" && o.kind !== "shade") ok(inside(o.box, s.w, s.h), `${name}: ${o.kind} за краем`);
      for (const t of txt) {
        ok(inside(textBox(t), s.w, s.h), `${name}: текст «${t.text}» за краем`);
        ok(t.size >= 7, `${name}: «${t.text}» ${t.size}px`);
        // Текст на кнопке — внутри неё; остальной — не на ней.
        if (btn) {
          const onBtn = Math.abs(t.y - (btn.box.y + btn.box.h / 2)) < 0.5 && t.align === "center" && t.x >= btn.box.x && t.x <= btn.box.x + btn.box.w;
          if (!onBtn) ok(!overlap(textBox(t), btn.box), `${name}: «${t.text}» наезжает на кнопку`);
        }
      }
      // Оффер (или заголовок, если оффера нет) — на баннере, хотя бы главным числом
      // (на крохотных полосах он сжимается: «фриспинов» → FS, «50 000» → 50K).
      const main = texts.offer || texts.headline;
      const key = /[+\-]?\d+%?/.exec(main)?.[0] ?? main.split(/\s+/)[0];
      ok(txt.some((t) => t.text.includes(key)), `${name}: нет оффера «${main}» (ищем «${key}»)`);
      // Текстовые строки не наезжают друг на друга.
      const nonBtn = txt.filter((t) => !btn || Math.abs(t.y - (btn.box.y + btn.box.h / 2)) >= 0.5);
      for (let i = 0; i < nonBtn.length; i++) for (let j = i + 1; j < nonBtn.length; j++) ok(!overlap(textBox(nonBtn[i]), textBox(nonBtn[j])), `${name}: строки «${nonBtn[i].text}» и «${nonBtn[j].text}» наезжают`);
    }
  }
}

// Персонаж отдельным слоем (GIF): внутри баннера, крупный, текст его не закрывает.
for (const s of [...sizes, ...gifSizes]) {
  const kind = gifKind(s.w, s.h);
  for (const [ti, texts] of TEXTS.entries())
    for (const hero of [{ w: 700, h: 1000 }, { w: 1000, h: 700 }]) {
      const name = `${s.w}×${s.h} (${kind}) тексты#${ti} персонаж ${hero.w}×${hero.h}`;
      const ops = layoutBanner(s.w, s.h, kind, { texts, accent: "#f5b324", hero, ctaArt: { w: 460, h: 130 } }, measure);
      const hb = (ops.find((o) => o.kind === "hero") as Extract<Op, { kind: "hero" }> | undefined)?.box;
      ok(!!hb, `${name}: нет персонажа`);
      if (!hb) continue;
      // Крупный персонаж может уйти за край плечом или низом — но не лицом (верх рамки).
      const face = { x: hb.x + hb.w * 0.25, y: hb.y, w: hb.w * 0.45, h: hb.h * 0.4 };
      ok(inside(kind === "strip" ? hb : face, s.w, s.h), `${name}: персонаж за краем`);
      // Мелкая полоса может убрать кнопку ради читаемого оффера.
      const bb = ops.find((o) => o.kind === "button") as Extract<Op, { kind: "button" }> | undefined;
      ok(!!bb || isMicroStrip(s), `${name}: нет кнопки`);
      if (bb) ok(!overlap(bb.box, face), `${name}: кнопка на лице`);
      ok(hb.h >= s.h * (kind === "strip" ? 0.55 : 0.28) || hb.w >= s.w * 0.28, `${name}: персонаж мелкий ${hb.w}×${hb.h}`);
      const txt = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text" && !o.noArt);
      ok(txt.length > 0, `${name}: нет текста`);
      for (const t of txt) {
        const tb = textBox(t);
        ok(inside(tb, s.w, s.h), `${name}: «${t.text}» за краем`);
        if (kind === "strip") ok(tb.x >= hb.x + hb.w - 1, `${name}: «${t.text}» на персонаже`);
        // В колонке текст может лишь коснуться макушки (верхние 25% рамки персонажа — обычно пустые).
        else ok(!overlap(tb, { x: hb.x, y: hb.y + hb.h * 0.25, w: hb.w, h: hb.h * 0.75 }), `${name}: «${t.text}» закрывает персонажа`);
      }
    }
}

// Иерархия и композиция: число крупнее заголовка, кнопка не больше текста, лица чистые.
for (const s of [...sizes, ...gifSizes]) {
  const kind = gifKind(s.w, s.h);
  const form = plateForm(kind);
  const P = PLATES[form];
  const faces: Record<string, { x: number; y: number; w: number; h: number }> = {
    square: { x: 0.4, y: 0.28, w: 0.2, h: 0.29 },
    portrait: { x: 0.45, y: 0.36, w: 0.21, h: 0.2 },
    tower: { x: 0.43, y: 0.47, w: 0.28, h: 0.16 },
    landscape: { x: 0.64, y: 0.1, w: 0.17, h: 0.38 },
  };
  for (const [ti, texts] of TEXTS.entries())
    for (const ctaArt of [null, { w: 683, h: 199 }])
      for (const hero of [null, { w: 1024, h: 1436 }]) {
        const name = `${s.w}×${s.h} (${kind}) тексты#${ti} композиция${hero ? " +персонаж" : ""}${ctaArt ? " +кнопка-ассет" : ""}`;
        const f = faces[form];
        const ops = layoutBanner(s.w, s.h, kind, { texts, accent: "#f5b324", logo: { w: 1000, h: 240 }, ctaArt, hero, plateSize: hero ? undefined : P, plateFaces: !hero && f ? [f] : undefined }, measure);
        const txt = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text" && !o.noArt);
        const btn = ops.find((o) => o.kind === "button") as Extract<Op, { kind: "button" }>;
        const logo = ops.find((o) => o.kind === "logo") as Extract<Op, { kind: "logo" }> | undefined;
        ok(txt.length > 0, `${name}: нет текста`);
        const num = Math.max(0, ...txt.filter((t) => t.color === "#f5b324").map((t) => t.size));
        const rest = Math.max(0, ...txt.filter((t) => t.color !== "#f5b324").map((t) => t.size));
        ok(num >= rest, `${name}: оффер ${num} мельче заголовка ${rest}`);
        ok(txt.every((t) => !/^[€$£₽+]$/.test(t.text.trim())), `${name}: одинокий знак строкой`);
        ok(!!btn || isMicroStrip(s), `${name}: нет кнопки`);
        if (btn) ok(btn.box.w * btn.box.h <= s.w * s.h * 0.16, `${name}: кнопка огромная ${btn.box.w}×${btn.box.h}`);
        if (kind !== "strip") {
          ok(btn.box.h <= s.h * 0.2, `${name}: кнопка высокая ${btn.box.h}`);
          ok(num >= Math.min(btn.box.h * 0.5, s.h * 0.05), `${name}: оффер ${num} рядом с кнопкой ${btn.box.h}`);
        }
        if (logo) for (const t of txt) ok(!overlap(textBox(t), logo.box), `${name}: «${t.text}» на лого`);
        if (logo) ok(!overlap(logo.box, btn.box), `${name}: лого на кнопке`);
        // Только текст (мелкие квадраты): подложка под сплошной тенью, лица не видно — заголовок можно опустить.
        const textOnly = ops.some((o) => o.kind === "shade" && o.dir === "full");
        if (!hero && f && kind !== "strip" && !textOnly) {
          const plate = ops[0] as Extract<Op, { kind: "plate" }>;
          const sc = Math.max(s.w / P.w, s.h / P.h);
          const fb = { x: (s.w - P.w * sc) / 2 + (plate.shift?.x ?? 0) + f.x * P.w * sc, y: (s.h - P.h * sc) / 2 + (plate.shift?.y ?? 0) + f.y * P.h * sc, w: f.w * P.w * sc, h: f.h * P.h * sc };
          for (const t of txt) ok(!overlap(textBox(t), fb), `${name}: «${t.text}» на лице`);
          ok(!overlap(btn.box, fb), `${name}: кнопка на лице`);
          if (logo) ok(!overlap(logo.box, fb), `${name}: лого на лице`);
        }
        if (ti === 3 && kind !== "strip") ok((textOnly || txt.some((t) => /WELCOME/.test(t.text))) && txt.some((t) => /150%/.test(t.text)) && txt.some((t) => /500/.test(t.text)), `${name}: потеряли текст: ${txt.map((t) => t.text).join(" / ")}`);
        ok(txt.filter((t) => /150%/.test(t.text)).length <= 1, `${name}: 150% дважды`);
      }
}

// Чистка склеенного оффера.
{
  const c = (headline: string, offer: string) => { const t: BannerTexts = cleanTexts<BannerTexts>({ headline, offer, cta: "" }); return [t.headline, t.offer, t.note ?? ""].join(" | "); };
  const eq = (got: string, want: string) => ok(got === want, `чистка: ${got} ≠ ${want}`);
  eq(c("WELCOME BONUS", "150% UP TO 500 EUR 150% bonus on first deposit 500 maximum bonus available"), "WELCOME BONUS | 150% UP TO 500 EUR | bonus on first deposit");
  eq(c("", "100 + 100 FS"), " | 100 + 100 FS | ");
  eq(c("", "100% до 100 € и 100 фриспинов"), " | 100% до 100 € и 100 фриспинов | ");
  eq(c("Welcome bonus", "Welcome bonus 200%"), "Welcome bonus | 200% | ");
  eq(c("", "+200% до 50 000 ₽ и 500 фриспинов"), " | +200% до 50 000 ₽ и 500 фриспинов | ");
  const rows = (o: string) => offerRows(o).map((r) => r.text).join(" | ");
  eq(rows("Фрибет 500 ₽"), "ФРИБЕТ | 500 ₽");
  eq(rows("UP TO €500"), "UP TO | €500");
  eq(rows("+200% до 50K ₽ + 500 FS"), "+200% | ДО 50K ₽ | + | 500 FS");
  eq(rows("150% UP TO 500 EUR"), "150% | UP TO 500 EUR");
  eq(rows("x2.5 odds"), "x2.5 | ODDS");
}

// Кадры GIF «по очереди»: порядок; каждый кадр — своя раскладка в баннере, без наездов на кнопку.
{
  const full = { headline: "Крути колесо викингов", offer: "+200% + 500 фриспинов", cta: "Забрать бонус", sub: "Только для новых игроков" };
  const names = (o: Parameters<typeof bannerSlides>[0]) => bannerSlides(o).map((x) => x.name).join(">");
  ok(names({ texts: full, accent: "#f5b324", logo: { w: 300, h: 100 } }) === "headline>offer>sub>brand", "кадры: порядок с лого и доп-текстом");
  ok(names({ texts: { ...full, sub: "" }, accent: "#f5b324" }) === "headline>offer", "кадры: без лого и доп-текста");
  ok(bannerSlides({ texts: { headline: "", offer: "+200%", cta: "Играть" }, accent: "#f5b324" }).length === 1, "кадры: одна надпись — чередовать нечего");
  ok(names({ texts: { ...full, sub: "", note: "Первый депозит · Кэшбэк 10% · До 5 мая" }, accent: "#f5b324" }) === "headline>offer>note>note", "кадры: условия своими кадрами");
  for (const s of [...sizes, ...gifSizes]) {
    const kind = gifKind(s.w, s.h);
    for (const ctaArt of [null, { w: 460, h: 130 }]) {
      for (const sl of bannerSlides({ texts: full, accent: "#f5b324", logo: { w: 300, h: 100 }, ctaArt })) {
        const name = `${s.w}×${s.h} кадр «${sl.name}»${ctaArt ? " +кнопка-ассет" : ""}`;
        const ops = layoutBanner(s.w, s.h, kind, sl.opts, measure);
        const btn = ops.find((o) => o.kind === "button") as Extract<Op, { kind: "button" }> | undefined;
        const txt = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text" && !o.noArt);
        const logo = ops.find((o) => o.kind === "logo") as Extract<Op, { kind: "logo" }> | undefined;
        ok(!!btn || isMicroStrip(s), `${name}: нет кнопки`);
        if (sl.name === "brand") {
          ok(!!logo && inside(logo.box, s.w, s.h), `${name}: нет лого или за краем`);
          ok(!!logo && (!btn || !overlap(logo.box, btn.box)), `${name}: лого на кнопке`);
          ok(!!logo && logo.box.h >= Math.min(s.h * 0.5, 24), `${name}: лого мелкое (${logo?.box.h}px)`);
          ok(txt.length === 0, `${name}: на кадре лого есть текст`);
        } else {
          ok(txt.length > 0, `${name}: пустой кадр`);
          ok(!logo, `${name}: лого на текстовом кадре`);
          for (const t of txt) {
            ok(inside(textBox(t), s.w, s.h), `${name}: «${t.text}» за краем`);
            ok(t.size >= 7, `${name}: «${t.text}» ${t.size}px`);
            if (btn) ok(!overlap(textBox(t), btn.box), `${name}: «${t.text}» на кнопке`);
          }
          if (sl.name === "offer" && kind === "strip") ok(txt.every((t) => t.color === "#f5b324"), `${name}: оффер не акцентом`);
        }
      }
    }
  }
}

// Сжатие оффера: кириллические окончания не остаются хвостом.
ok(compactOffer("+200% до 50 000 ₽ и 500 фриспинов") === "+200% до 50K ₽ + 500 FS", `compactOffer: ${compactOffer("+200% до 50 000 ₽ и 500 фриспинов")}`);
ok(compactOffer("Фрибет 5 000 ₽") === "FB 5K ₽", `compactOffer фрибет: ${compactOffer("Фрибет 5 000 ₽")}`);

// Надписи-ассеты: лист режется ровно на слова, тень не даёт лишней полосы.
{
  const rows = [...Array(10).fill(0), ...Array(30).fill(50), ...Array(3).fill(0), ...Array(4).fill(9), ...Array(20).fill(0), ...Array(30).fill(60), ...Array(10).fill(0)];
  const b = bandsFromAlpha(rows, 2);
  ok(!!b && b.length === 2 && b[0][0] === 10 && b[0][1] === 47 && b[1][0] === 67 && b[1][1] === 97, `bandsFromAlpha: ${JSON.stringify(b)}`);
  ok(bandsFromAlpha(rows, 3) === null, "bandsFromAlpha: 3 полосы из 2");
  // Свечение склеило две строки: режем по провалу плотности.
  const glued = [...Array(5).fill(0), ...Array(40).fill(300), ...Array(10).fill(12), ...Array(40).fill(280), ...Array(5).fill(0)];
  const g2 = bandsFromAlpha(glued, 2);
  ok(!!g2 && g2.length === 2 && g2[0][1] >= 45 && g2[0][1] <= 55, `bandsFromAlpha склейка: ${JSON.stringify(g2)}`);
  // Срезы персонажа: круг, обрезанный краем, скругляется; длинный срез — помечается; целый не трогаем.
  {
    const W = 200, H = 300;
    const pic = (f: (x: number, y: number) => boolean) => {
      const d = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (f(x, y)) d[(y * W + x) * 4 + 3] = 255;
      return d;
    };
    const disc = (cx: number, r: number) => pic((x, y) => (x - cx) ** 2 + (y - 150) ** 2 < r * r);
    const col = (d: Uint8Array, x: number) => Array.from({ length: H }, (_, y) => d[(y * W + x) * 4 + 3]).filter((a) => a > 60).length;
    for (const cx of [55, W - 1 - 55]) {
      const d = disc(cx, 60);
      const x = cx < W / 2 ? 0 : W - 1;
      const before = col(d, x);
      const c = softenHeroCuts(d, W, H);
      ok(!!c && !c.left && !c.right && col(d, x) < before * 0.8, `heroEdge: короткий срез скруглён (${cx})`);
      ok(d[(150 * W + cx) * 4 + 3] === 255, "heroEdge: середина цела");
    }
    ok(softenHeroCuts(disc(100, 60), W, H) === null, "heroEdge: целый персонаж не тронут");
    const long = softenHeroCuts(pic((x, y) => x > 120 && y > 60), W, H);
    ok(!!long?.right && !long.left, "heroEdge: длинный срез справа");
  }
  // Огрызки соседних строк листа: у края стираем, слово и знак над буквой (Й) остаются.
  {
    const W = 100, H = 60;
    const d = new Uint8Array(W * H * 4);
    const fill = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[(y * W + x) * 4 + 3] = 255;
    };
    const at = (x: number, y: number) => d[(y * W + x) * 4 + 3];
    fill(10, 18, 90, 48); // слово
    fill(40, 11, 50, 15); // знак над буквой
    fill(20, 1, 40, 4); // сосед сверху
    fill(60, 56, 80, 59); // сосед снизу
    ok(dropCrumbs(d, W, H) && !at(30, 2) && !at(70, 57), "dropCrumbs: огрызки у края стёрты");
    ok(at(50, 30) === 255 && at(45, 12) === 255, "dropCrumbs: слово и знак над буквой целы");
    ok(!dropCrumbs(d, W, H), "dropCrumbs: чистую надпись не трогаем");
  }
  ok(sameWord("КРУТИ", "KPYTИ") && !sameWord("500", "5OO"), "sameWord");
  const tk = sheetTokens([{ text: "Крути колесо", role: "light" }, { text: "+200% до 50 000 ₽" }, { text: "Крути" }]);
  ok(tk.map((t) => t.text).join("|") === "КРУТИ|КОЛЕСО|+200%|ДО|50 000|₽" && tk[2].role === "accent", `sheetTokens: ${JSON.stringify(tk)}`);
}

// Перенос по смыслу: «+» и «и» — со следующим, предлог — с числом, число — со словом.
{
  const u = (t: string) => wrapUnits(t).map((x) => x.join(" ")).join(" | ");
  ok(u("+200% + 500 ФРИСПИНОВ") === "+200% | + 500 ФРИСПИНОВ", `wrapUnits: ${u("+200% + 500 ФРИСПИНОВ")}`);
  ok(u("+200% до 50 000 ₽ и 500 фриспинов") === "+200% | до 50 000 ₽ | и 500 фриспинов", `wrapUnits: ${u("+200% до 50 000 ₽ и 500 фриспинов")}`);
  ok(u("Крути колесо викингов") === "Крути | колесо | викингов", "wrapUnits: заголовок по словам");
}

// Условия из ТЗ на полосах — строкой по низу, целиком; оффер при этом не теряется.
{
  const note = "На первый депозит от 5 000 ₸. Вейджер x35 · 18+";
  const texts = { headline: "Бонус новичка", offer: "150% до 500 000 ₸ + 100 фриспинов", cta: "Забрать бонус", note };
  for (const [w, h] of [[728, 90], [970, 90], [468, 60], [320, 50], [320, 100], [970, 250]]) {
    const ops = layoutBanner(w, h, layerKind(w, h) ?? "strip", { texts, accent: "#f5b324", logo: { w: 400, h: 100 }, ctaArt: { w: 460, h: 130 } }, measure);
    const all = ops.map((o) => (o.kind === "text" ? o.text : "")).join(" ").toUpperCase();
    if (isMicroStrip({ w, h })) { ok(/150%/.test(all) && /100/.test(all), `${w}×${h}: оффер неполный — ${all}`); continue; }
    ok(all.includes(note.toUpperCase()), `${w}×${h}: нет условий на полосе`);
    ok(/150%/.test(all) && /100/.test(all), `${w}×${h}: оффер неполный — ${all}`);
    const n = ops.find((o) => o.kind === "text" && o.text === note);
    ok(!!n && n.kind === "text" && n.y + n.size * 0.5 <= h + 0.5 && n.size >= 6, `${w}×${h}: строка условий за краем или мельче 6 px`);
  }
}

// Английский оффер из ТЗ (BetPrime): на башнях и 320×50 оффер не уступает заголовку,
// условия есть и не крупнее слов оффера, «₦50,000» не превращается в «₦50 000».
{
  const texts = { headline: "Champions League Night", offer: "100% Welcome Bonus up to ₦50,000", cta: "Bet Now", brand: "BetPrime", note: "18+ | T&Cs apply. Min odds 1.50" };
  for (const [w, h] of [[160, 600], [120, 600], [300, 600], [320, 50], [320, 100], [728, 90]]) {
    const ops = layoutBanner(w, h, gifKind(w, h), { texts, accent: "#f5b324", logo: { w: 400, h: 100 }, ctaArt: { w: 460, h: 130 } }, measure);
    const tx = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text");
    const all = tx.map((o) => o.text).join(" ").toUpperCase();
    ok(/100%/.test(all) && /WELCOME/.test(all), `EN ${w}×${h}: нет оффера — ${all}`);
    ok(/T&CS/.test(all) || isMicroStrip({ w, h }), `EN ${w}×${h}: нет условий — ${all}`);
    ok(!/50 000/.test(all), `EN ${w}×${h}: тысячи переписаны — ${all}`);
    const word = tx.find((o) => /WELCOME/i.test(o.text));
    const note = tx.find((o) => /T&C/i.test(o.text));
    if (word && note && h >= 250) ok(note.size <= word.size, `EN ${w}×${h}: условия крупнее оффера`);
  }
}

// Оффер дословно, пока он влезает читаемо: «300 000 ₸ + 100 фриспинов» на 1200×628 не
// сжимается в «300K ₸ + 100 FS» ради крупных букв (проверка ресайзов по ТЗ это ловит).
{
  const texts = { headline: "Звёздная неделя", offer: "150% на первый депозит до 300 000 ₸ + 100 фриспинов", cta: "Играть", brand: "Vulkan Star", note: "18+ | Играйте ответственно" };
  for (const [w, h] of [[1200, 628], [1080, 1080], [300, 250], [1080, 1920], [970, 250]]) {
    const ops = layoutBanner(w, h, gifKind(w, h), { texts, accent: "#f5b324", logo: { w: 400, h: 100 }, ctaArt: { w: 460, h: 130 } }, measure);
    const all = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text").map((o) => o.text).join(" ").toUpperCase();
    ok(/300\s000/.test(all) && /ФРИСПИНОВ/.test(all), `KZ ${w}×${h}: оффер сжат, хотя место есть — ${all}`);
  }
  for (const [w, h] of [[320, 50], [728, 90]]) {
    const ops = layoutBanner(w, h, gifKind(w, h), { texts, accent: "#f5b324", logo: { w: 400, h: 100 }, ctaArt: { w: 460, h: 130 } }, measure);
    const all = ops.filter((o): o is Extract<Op, { kind: "text" }> => o.kind === "text").map((o) => o.text).join(" ").toUpperCase();
    ok(/150%/.test(all) && /(300\s000|300K)/.test(all) && /(ФРИСПИНОВ|FS)/.test(all), `KZ ${w}×${h}: оффер неполный — ${all}`);
  }
}

if (fails.length) {
  console.log(fails.map((f) => "✗ " + f).join("\n"));
  console.log(`\n${fails.length} проблем, ${pass} проверок прошли`);
  process.exit(1);
}
console.log(`✓ все ${pass} проверок прошли (${sizes.length} тонких размеров + ${gifSizes.length} для GIF)`);
