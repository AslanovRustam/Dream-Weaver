// Лендинг на премиум-сцене: первый экран — сцена плейбла, ниже — блоки
// landingKit (бонусы, игры, доверие, шаги, лента, отзывы, FAQ, подвал 18+).
//
// Сцена встроена iframe-ом srcdoc того же источника: её документ со своими
// стилями (body без прокрутки, touch-action: none) не мешает странице, а
// кнопка сцены через parent.__goCta уводит на оффер так же, как кнопки
// блоков — с событиями пикселей и параметрами адреса (subid, click_id).
// Палец на сцене страницу не прокрутит, поэтому под ней — полоса «к блокам»:
// сцена занимает экран без её высоты.
//
// Две раскладки первого экрана (extras.look.sceneHero):
// - promo (по умолчанию) — шапка с лого и кнопкой; слева заголовок и оффер
//   крупно, справа (на телефоне — под ними) игра в рамке «LIVE»; фон первого
//   экрана — фон сцены от ИИ, вокруг рамки — объекты от ИИ, у оффера — награда;
//   шрифты Unbounded + Manrope, у блоков ниже — номера секций. Сцена — в режиме
//   embed: без своего лого, заголовка и юр. строки (их показывает страница);
// - full — сцена на весь экран, как раньше.

import { kitParts, type LandingExtras, type LandingKind } from "./landingKit";
import type { SceneConfig, SceneId } from "./scenes/build";

/**
 * Первый экран промо из конфига сцены: бренд, лого, фон и награда от ИИ, а вокруг
 * рамки — детали сцены от ИИ (сундук, шар, монеты…), какие есть.
 */
export function promoFromScene(cfg: SceneConfig, o: { headline: string; offer: string; cta: string; game: string }): ScenePromo {
  const floats = Object.values(cfg.art ?? {}).filter((v): v is string => typeof v === "string" && /^data:image\//.test(v));
  return { brand: cfg.brandName, logo: cfg.logo, bg: cfg.bgImage, reward: cfg.reward, floats, ...o };
}

/** Баскетбол, пенальти и викторина — под спорт, остальные сцены — казино. */
export function sceneLandingKind(scene: SceneId): LandingKind {
  return scene === "basket" || scene === "penalty" || scene === "quiz" ? "sport" : "casino";
}

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function wrapSceneLanding(
  sceneHtml: string,
  opts: { extras: LandingExtras; accent: string; ctaUrl: string; kind: LandingKind; title: string; promo?: ScenePromo },
): string {
  // Промо-раскладка: шапка, текст и оффер, игра в рамке — в первом экране.
  if (opts.promo && opts.extras.look.sceneHero !== "full") return promoPage(sceneHtml, { ...opts, promo: opts.promo });
  // Своя анимация, линии и объекты первого экрана — у механик; у сцены своя хореография.
  const extras: LandingExtras = { ...opts.extras, look: { ...opts.extras.look, intro: false, lines: "off", floaters: false } };
  const k = kitParts(extras, opts.accent, true, opts.ctaUrl, opts.kind);
  return `<!doctype html>
<html lang="${k.lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<title>${esc(opts.title)}</title>
${k.head}
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{background:#0b0815}
  .sceneHero{position:relative;height:calc(100vh - 56px);height:calc(100svh - 56px);min-height:480px;background:#000}
  .sceneHero iframe{display:block;width:100%;height:100%;border:0}
  .sceneMore{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:56px;border:0;cursor:pointer;color:#fff;background:linear-gradient(180deg,#000,#0b0815);font:800 13px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase}
  .sceneMore svg{width:18px;height:18px;animation:smBob 1.4s ease-in-out infinite}
  @keyframes smBob{50%{transform:translateY(4px)}}
  @media (prefers-reduced-motion:reduce){.sceneMore svg{animation:none}}
${k.css}
</style>
</head>
<body>
  <div class="sceneHero"><iframe title="${esc(opts.title)}" srcdoc="${esc(sceneHtml)}" allow="autoplay; fullscreen"></iframe></div>
  <button type="button" class="sceneMore" onclick="var e=document.querySelector('.ex');if(e)e.scrollIntoView({behavior:'smooth'})">${esc(k.strings.more)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  ${k.after}
  ${k.script}
</body>
</html>`;
}

// ---------------------------------------------------------------- промо-раскладка

/**
 * Что знает страница о кампании для первого экрана промо-раскладки.
 * Картинки — от ИИ (фон сцены, награда, парящие объекты); нет — без них.
 */
export type ScenePromo = {
  brand: string;
  logo: string;
  headline: string;
  /** Оффер уже «человеческий» (humanizeOffer): «222 фриспина + 50 000 ₽». */
  offer: string;
  cta: string;
  /** Название игры для полоски над сценой: «PLINKO». */
  game: string;
  bg?: string;
  reward?: string;
  floats?: string[];
  /** Персонажи от ИИ (механики): на телефоне первый — справа от заголовка, на десктопе — по бокам рамки с игрой. */
  chars?: string[];
  /** У игры своя большая кнопка (Крутить, Старт) — кнопка оффера под ней обводкой, чтобы не было двух одинаковых. */
  ctaOutline?: boolean;
  /** Высота области игры: у колеса и слота — почти квадрат, у сцены — вся высота. CSS-значения. */
  frame?: { mobile: string; desktop: string };
};

const img = (u: string | undefined) => (u && /^data:image\//.test(u) ? u : "");

/** Заголовок в две строки: вторая — акцентом. Свой перенос (\n) главнее. */
function headlineHtml(h: string): string {
  const t = h.trim();
  if (!t) return "";
  const [a, b] = t.includes("\n") ? [t.slice(0, t.indexOf("\n")), t.slice(t.indexOf("\n") + 1)] : split(t);
  return b ? `${esc(a)}<br><span>${esc(b)}</span>` : `<span>${esc(a)}</span>`;
}
function split(t: string): [string, string] {
  const w = t.split(/\s+/);
  if (w.length < 2) return [t, ""];
  let best = 1;
  let bestD = Infinity;
  for (let i = 1; i < w.length; i++) {
    const d = Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length);
    if (d < bestD) [best, bestD] = [i, d];
  }
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}

/** Оффер крупно: числа большими, слова к ним — мелко («222 фриспина + 50 000 ₽»). */
function offerHtml(offer: string): string {
  // «+200% и 500 фриспинов» — две части, как «+200% + 500 фриспинов»: союз между частями — плюсом.
  const parts = offer.split(/\s(?:\+|и|і|та|and|y|e|und|et|ve)\s(?=[+\d])/i).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return "";
  return parts
    .map((p) => {
      // «Бонус 222 фриспина»: слова до числа и после — мелко, число — крупно.
      const m = /^(\D*?)\s*([+\-]?\d[\d  .,]*%?)\s*(.*)$/.exec(p);
      if (!m) return `<span class="w">${esc(p)}</span>`;
      const [, pre, num, post] = m;
      return `<span>${pre.trim() ? `<small>${esc(pre.trim())}</small> ` : ""}${esc(num.trim())}${post ? ` <small>${esc(post)}</small>` : ""}</span>`;
    })
    .join('<b class="plus">+</b>');
}

/** Персонаж на сцене: лучи и ореол позади, световое пятно под ногами. */
const charStage = (src: string, cls: string) => `<div class="pStage ${cls}"><i class="rays"></i><i class="halo"></i><i class="floor"></i><img src="${src}" alt=""/></div>`;

const PROMO_FONTS =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&family=Unbounded:wght@600;700;800;900&display=swap">';

function promoCss(accent: string): string {
  const head = `Unbounded,"Arial Black",Arial,sans-serif`;
  const body = `Manrope,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif`;
  return `
  :root{--ac:${accent};--gold:#ffd34d}
  body{font-family:${body};color:#fff}
  .pHead{position:relative;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:1180px;margin:0 auto;padding:max(14px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) 14px max(16px,env(safe-area-inset-left))}
  .pLogo{display:flex;align-items:center;min-width:0;height:36px;font:900 20px/1 ${head};letter-spacing:-.01em;text-transform:uppercase;color:#fff}
  .pLogo img{max-height:36px;max-width:160px;object-fit:contain}
  .pHR{display:flex;align-items:center;gap:10px}
  .pBadge{display:none;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);font:800 11px/1 ${body};letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.75)}
  .pBadge i{width:7px;height:7px;border-radius:50%;background:var(--ac);box-shadow:0 0 10px var(--ac)}
  .pBtn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:14px;padding:16px 22px;cursor:pointer;font:800 14px/1 ${body};letter-spacing:.06em;text-transform:uppercase;color:#0b0815;background:var(--ac);box-shadow:0 10px 30px color-mix(in srgb,var(--ac) 45%,transparent),inset 0 1px 0 rgba(255,255,255,.4)}
  .pBtn:active{transform:translateY(1px)}
  .pBtnSm{padding:11px 16px;font-size:12px;border-radius:12px}
  .pBtn.ghost{background:transparent;color:var(--ac);box-shadow:inset 0 0 0 2px var(--ac),0 8px 24px color-mix(in srgb,var(--ac) 18%,transparent)}
  .pHero{position:relative;overflow:hidden;padding:8px 0 34px}
  .pBg{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.32;filter:saturate(1.1);-webkit-mask-image:linear-gradient(180deg,#000 30%,transparent);mask-image:linear-gradient(180deg,#000 30%,transparent)}
  .pHero::before{content:"";position:absolute;inset:-20% -10% auto -10%;height:80%;background:radial-gradient(50% 60% at 20% 30%,color-mix(in srgb,var(--ac) 30%,transparent),transparent 70%),radial-gradient(40% 50% at 85% 40%,rgba(124,58,237,.35),transparent 70%);pointer-events:none}
  .pWrap{position:relative;z-index:2;display:grid;grid-template-areas:"copy" "game" "act";gap:18px;max-width:1180px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(16px,env(safe-area-inset-left))}
  .pCopy{grid-area:copy;min-width:0;position:relative}
  .pEye{display:flex;align-items:center;gap:8px;font:800 11px/1 ${body};letter-spacing:.16em;text-transform:uppercase;color:var(--ac)}
  .pEye b{color:var(--gold);font-size:14px}
  .pHero h1{margin-top:12px;font:900 clamp(30px,8.6vw,72px)/.98 ${head};letter-spacing:-.03em;text-transform:uppercase;overflow-wrap:break-word;hyphens:auto}
  .pHero h1 span{background:linear-gradient(90deg,var(--ac),var(--gold));-webkit-background-clip:text;background-clip:text;color:transparent}
  .pBonusT{margin-top:16px;font:800 11px/1 ${body};letter-spacing:.14em;text-transform:uppercase;color:var(--gold)}
  .pBonus{position:relative;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-top:8px;padding-right:clamp(64px,18vw,0px);font:900 clamp(28px,7.4vw,52px)/1.05 ${head};letter-spacing:-.02em}
  .pBonus small{font-size:.42em;letter-spacing:0;color:var(--gold);text-transform:uppercase}
  .pBonus .w{font-size:.62em}
  .pBonus .plus{color:var(--ac)}
  .pBonus img{position:absolute;right:0;top:50%;width:clamp(64px,18vw,110px);transform:translateY(-55%);filter:drop-shadow(0 10px 18px rgba(0,0,0,.5));animation:pBobImg 4s ease-in-out infinite}
  .pFine{margin-top:8px;font-size:12px;color:rgba(255,255,255,.55)}
  /* Надписи баннера блоком: картинка по краю букв, своя высота на телефоне и на десктопе. */
  .pSr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  .pLock{position:relative;z-index:4;display:block;width:auto;height:auto;max-width:min(100%,460px);max-height:min(36svh,330px);margin:4px auto 0;filter:drop-shadow(0 6px 18px rgba(0,0,0,.45));animation:pRise .8s cubic-bezier(.2,.8,.2,1) both}
  .hasChar .pLock{max-width:56%;margin-left:0}
  .pGame{grid-area:game;position:relative;justify-self:center;width:100%;max-width:460px}
  .pCard{position:relative;z-index:2;border-radius:26px;padding:10px;background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.02));border:1px solid color-mix(in srgb,var(--ac) 45%,transparent);box-shadow:0 0 0 6px rgba(255,255,255,.02),0 30px 70px rgba(0,0,0,.55),0 0 60px color-mix(in srgb,var(--ac) 22%,transparent)}
  .pTop{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 10px;font:800 10.5px/1 ${body};letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.75)}
  .pTop i{display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:#3dffb0;box-shadow:0 0 10px #3dffb0;animation:pLive 1.4s ease-in-out infinite}
  .pTop em{font-style:normal;padding:5px 9px;border-radius:999px;background:rgba(255,255,255,.07)}
  .pFrame{height:var(--fhd,min(68svh,620px));min-height:360px;border-radius:18px;overflow:hidden;background:#000}
  .pFrame.clear{background:transparent}
  /* Персонаж «на сцене», как на афише: крупно, за текстом, позади — медальон-ореол и медленные
     лучи акцента, ноги растворяются в световом пятне на полу (низ картинки уходит в прозрачность).
     Не висит в воздухе и не сидит в коробке. Телефон — справа в первом экране, на краю экрана;
     десктоп — по бокам рамки с игрой. */
  .pStage{position:absolute;z-index:1;pointer-events:none}
  .pStage .rays{position:absolute;left:50%;top:44%;width:170%;aspect-ratio:1;translate:-50% -50%;background:repeating-conic-gradient(color-mix(in srgb,var(--ac) 55%,transparent) 0 5deg,transparent 5deg 15deg);-webkit-mask:radial-gradient(closest-side,#000 25%,transparent 78%);mask:radial-gradient(closest-side,#000 25%,transparent 78%);opacity:.75;animation:pSpin 60s linear infinite}
  .pStage .halo{position:absolute;left:50%;top:40%;width:116%;aspect-ratio:1;translate:-50% -50%;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--ac) 50%,transparent),color-mix(in srgb,var(--ac) 14%,transparent) 70%,transparent);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--ac) 65%,#fff 35%),inset 0 0 30px color-mix(in srgb,var(--ac) 55%,transparent),0 0 50px color-mix(in srgb,var(--ac) 35%,transparent);animation:pHalo 4s ease-in-out infinite}
  .pStage .floor{position:absolute;left:-4%;right:-4%;bottom:0;height:22%;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--ac) 60%,#fff 10%),color-mix(in srgb,var(--ac) 22%,transparent) 55%,transparent);filter:blur(5px)}
  .pStage img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:bottom center;filter:drop-shadow(0 0 22px color-mix(in srgb,var(--ac) 35%,transparent));-webkit-mask-image:linear-gradient(180deg,#000 66%,transparent 97%);mask-image:linear-gradient(180deg,#000 66%,transparent 97%);animation:pRise .9s cubic-bezier(.2,.8,.2,1) both}
  /* Телефон: персонаж — правая половина, текст — левая (подзаголовок на теле не читался). */
  .pStage.m{right:-16px;top:-4px;bottom:-6px;width:min(52vw,300px)}
  .pStage.d{display:none}
  /* Текст поверх персонажа: слева — мягкая тень под текстом, заголовок не лезет на лицо. */
  /* Ниже ростом, чтобы игра с её кнопкой влезала в первый экран телефона. */
  .hasChar .pCopy{min-height:min(64vw,300px)}
  .hasChar .pCopy::before{content:"";position:absolute;z-index:2;inset:-20px 0 -10px -16px;background:linear-gradient(90deg,rgba(11,8,21,.8),rgba(11,8,21,.45) 45%,transparent 68%);pointer-events:none}
  .hasChar .pEye,.hasChar .pCopy h1,.hasChar .pBonusT,.hasChar .pBonus,.hasChar .pFine{position:relative;z-index:4}
  .hasChar .pCopy h1{max-width:56%;font-size:clamp(24px,6.6vw,46px);overflow-wrap:normal;hyphens:manual;text-shadow:0 4px 24px rgba(0,0,0,.6)}
  .hasChar .pBonus{max-width:72%;font-size:clamp(24px,6.4vw,52px);text-shadow:0 2px 16px rgba(0,0,0,.8)}
  .hasChar .pFine{max-width:52%}
  .pFrame iframe{display:block;width:100%;height:100%;border:0}
  .pFl{position:absolute;z-index:1;width:clamp(56px,14vw,96px);filter:drop-shadow(0 12px 18px rgba(0,0,0,.5));animation:pBob 5s ease-in-out infinite;pointer-events:none}
  .pFl.a{left:-6%;top:12%}.pFl.b{right:-7%;top:46%;animation-delay:-1.6s}.pFl.c{left:-4%;bottom:6%;animation-delay:-3s}
  .pAct{grid-area:act;display:flex;flex-direction:column;gap:12px}
  .pAct .pBtn{width:100%;max-width:420px;font-size:15px;padding:18px 22px}
  .pTrust{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:rgba(255,255,255,.6)}
  .pTrust span::before{content:"✓";margin-right:6px;color:var(--ac);font-weight:800}
  /* 18+ и условия — в первом экране (требование площадок), мелко под кнопкой. */
  .pAct .pLegal{position:static;padding:0;text-align:left;font-size:10.5px;line-height:1.35;color:rgba(255,255,255,.5);text-shadow:none}
  @keyframes pBob{50%{transform:translateY(-10px) rotate(-3deg)}}
  @keyframes pBobImg{50%{transform:translateY(calc(-55% - 8px)) rotate(-4deg)}}
  @keyframes pLive{50%{opacity:.35}}
  @keyframes pSpin{to{rotate:360deg}}
  @keyframes pHalo{50%{scale:1.04;opacity:.85}}
  @keyframes pRise{from{opacity:0;translate:0 24px}}
  @media(min-width:640px){.pBadge{display:inline-flex}}
  /* Телефон: игра без рамки — сразу под текстом, во всю ширину и как можно выше;
     кнопки — на всю ширину; парящие объекты не лезут на игру. */
  @media(max-width:959px){
    .pGame{max-width:none;width:auto;margin:0 -16px;justify-self:stretch}
    .pCard{padding:0;border:0;border-radius:0;background:none;box-shadow:none}
    .pTop,.pFl{display:none}
    .pFrame{height:var(--fhm,min(82svh,760px));min-height:360px;border-radius:0}
    .pAct .pBtn{max-width:none}
    /* «Сначала игра»: игра сразу под шапкой и ниже ростом, чтобы заголовок и оффер
       выглядывали в первом экране; персонаж и текст — под игрой. */
    .gameFirst.pHero{padding-top:0}
    .gameFirst .pWrap{grid-template-areas:"game" "copy" "act"}
    .gameFirst .pFrame{height:min(var(--fhm,82svh),62svh)}
  }
  @media(min-width:960px){
    .pHero{padding:24px 0 64px}
    /* Колонка текста — половина экрана: заголовок по её ширине, слова не рвутся. */
    .pHero h1{font-size:clamp(34px,4.4vw,68px)}
    .pWrap{grid-template-columns:1.05fr .95fr;grid-template-areas:"copy game" "act game";column-gap:48px;align-items:center}
    .pAct{align-self:start}
    .pAct .pBtn{width:auto}
    .pFrame{height:var(--fhd,min(76vh,720px))}
    .pStage.m{display:none}
    .pStage.d{display:block;bottom:-4%;height:86%;width:52%}
    .pStage.d.l{left:-38%}.pStage.d.r{right:-38%}
    /* Один персонаж (вырезка из слоёв баннера) — крупно, на стыке текста и игры, за рамкой:
       как герой на баннере, а не фигурка в щели между колонками. */
    .oneChar .pStage.d.l{left:-64%;width:84%;height:100%;bottom:-6%}
    .oneChar .pCopy,.oneChar .pAct{position:relative;z-index:3}
    .oneChar .pAct .pLegal,.oneChar .pAct .pTrust{max-width:62%}
    /* Кнопка не заходит на руку персонажа: колонка текста кончается там, где начинается его сцена. */
    .oneChar .pAct .pBtn{max-width:min(420px,58%)}
    .hasChar .pCopy{min-height:0}
    .hasChar .pCopy::before{display:none}
    .hasChar .pBonus{font-size:clamp(28px,7.4vw,52px)}
    .hasChar .pCopy h1,.hasChar .pBonus,.hasChar .pFine{max-width:none}
    .hasChar .pCopy h1{font-size:clamp(34px,4.4vw,68px)}
    .pLock,.hasChar .pLock{max-width:min(100%,600px);max-height:min(50vh,470px);margin:0}
    .pBonus{padding-right:0}
    .pBonus img{position:static;transform:none;margin-left:6px;animation-name:pBob}
  }
  @media(prefers-reduced-motion:reduce){.pFl,.pBonus img,.pTop i,.pStage *,.pLock{animation:none}}
  /* Блоки ниже — тем же шрифтом и с номерами секций, как в первом экране. */
  .ex{font-family:${body};counter-reset:psec}
  .ex h2{font-family:${head};letter-spacing:-.02em;text-transform:uppercase}
  .ex section{counter-increment:psec}
  .ex section>h2::before{content:counter(psec,decimal-leading-zero) " /";display:block;margin-bottom:10px;font:800 12px/1 ${body};letter-spacing:.18em;color:var(--ac);-webkit-text-fill-color:var(--ac)}
  `;
}

/**
 * Промо-страница вокруг игры: сцены плейблов и механики (колесо, слот, crash,
 * матч — их сборщики в режиме embed отдают только игру). Шапка, заголовок,
 * оффер, игра, кнопка, блоки — одинаково у всех лендингов.
 */
export function buildPromoPage(gameHtml: string, opts: { extras: LandingExtras; accent: string; ctaUrl: string; kind: LandingKind; title: string; promo: ScenePromo }): string {
  return promoPage(gameHtml, opts);
}

function promoPage(sceneHtml: string, opts: { extras: LandingExtras; accent: string; ctaUrl: string; kind: LandingKind; title: string; promo: ScenePromo }): string {
  const extras: LandingExtras = { ...opts.extras, look: { ...opts.extras.look, intro: false, lines: "off", floaters: false } };
  const k = kitParts(extras, opts.accent, true, opts.ctaUrl, opts.kind);
  const s = k.strings;
  const p = opts.promo;
  // Надписи баннера блоком (вырезки мастера) — вместо набранных шрифтом заголовка и оффера.
  const lock = !opts.extras.look.lockupOff ? img(opts.extras.look.lockup) : "";
  // Лого из баннера — уже с подложкой, как на баннере (тёмное лого на тёмной шапке видно).
  const logoSrc = (lock ? img(opts.extras.look.lockupBrand) : "") || img(p.logo) || img(opts.extras.look.lockupBrand);
  const logo = logoSrc ? `<img src="${logoSrc}" alt="${esc(p.brand)}"/>` : esc(p.brand || "LOGO");
  const floats = (p.floats ?? []).map(img).filter(Boolean).slice(0, 3);
  const cta = esc(p.cta || s.claimNow);
  const chars = (p.chars ?? []).map(img).filter(Boolean).slice(0, 2);
  const frameVars = p.frame ? ` style="--fhm:${p.frame.mobile};--fhd:${p.frame.desktop}"` : "";
  return `<!doctype html>
<html lang="${k.lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<title>${esc(opts.title)}</title>
${PROMO_FONTS}
${k.head}
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{background:#0b0815}
${promoCss(/^#[0-9a-fA-F]{6}$/.test(opts.accent) ? opts.accent : "#3dffb0")}
${k.css}
</style>
</head>
<body>
  <header class="pHead"><span class="pLogo">${logo}</span><div class="pHR"><span class="pBadge"><i></i>${esc(s.promoBadge)}</span><button type="button" class="pBtn pBtnSm" data-excta>${cta} ↗</button></div></header>
  <section class="pHero${chars.length ? " hasChar" : ""}${chars.length === 1 ? " oneChar" : ""}${extras.look.mobileOrder === "game" ? " gameFirst" : ""}">
    ${img(p.bg) ? `<div class="pBg" style="background-image:url('${p.bg}')"></div>` : ""}
    <div class="pWrap">
      <div class="pCopy">
        ${
          lock
            ? `<h1 class="pSr">${esc([p.headline, p.offer].filter((t) => t.trim()).join(" — "))}</h1><img class="pLock" src="${lock}" alt=""/>`
            : `<div class="pEye"><b>✦</b>${esc(s.promoEyebrow)}</div>
        <h1>${headlineHtml(p.headline)}</h1>`
        }
        ${chars[0] ? charStage(chars[0], "m") : ""}
        ${lock ? (p.offer.trim() ? `<p class="pFine">${esc(s.promoFine)}</p>` : "") : p.offer.trim() ? `<div class="pBonusT">${esc(s.promoBonus)}</div><div class="pBonus">${offerHtml(p.offer)}${img(p.reward) ? `<img src="${p.reward}" alt=""/>` : ""}</div><p class="pFine">${esc(s.promoFine)}</p>` : ""}
      </div>
      <div class="pGame">
        ${floats.map((u, i) => `<img class="pFl ${"abc"[i]}" src="${u}" alt=""/>`).join("")}
        ${chars.map((u, i) => charStage(u, `d ${i ? "r" : "l"}`)).join("")}
        <div class="pCard"><div class="pTop"><span><i></i>${esc(p.game)} LIVE</span><em>${esc(s.promoDemo)}</em></div><div class="pFrame${p.frame ? " clear" : ""}"${frameVars}><iframe title="${esc(p.game)}" srcdoc="${esc(sceneHtml)}" allow="autoplay; fullscreen"></iframe></div></div>
      </div>
      <div class="pAct"><button type="button" class="pBtn${p.ctaOutline ? " ghost" : ""}" data-excta>${cta} ↗</button><div class="pTrust"><span>${esc(s.promoTrust1)}</span><span>${esc(s.promoTrust2)}</span></div>${extras.legal.trim() ? `<p class="exLegalLine pLegal">${esc(extras.legal)}</p>` : ""}</div>
    </div>
  </section>
  ${k.after}
  ${k.script}
</body>
</html>`;
}
