// Скриншоты страниц из ТЗ — для сайтов, которые собираются скриптами (казино,
// букмекеры): без браузера у них в HTML пусто, видно только название и лого.
// Со скриншотом модель видит стиль, палитру, персонажей и текущие акции, а
// текст страницы берём уже отрисованный.
//
// Браузер — системный Chromium (puppeteer-core его не скачивает):
//   CHROME_PATH=/path/to/chromium — явный путь; иначе ищем chromium /
//   chromium-browser / google-chrome в PATH (на проде: NIXPACKS_PKGS=chromium),
//   на Windows — установленный Chrome. Нет браузера — скриншотов нет, всё
//   остальное работает как раньше. TZ_SCREENSHOTS=0 — выключить.
//
// Сайт закрыт по стране (403/451 или «not allowed in your country») и задан
// FETCH_PROXY_URL — переснимаем вторым браузером через прокси страны оффера.
//
// Безопасность: страница не может достучаться до внутренней сети сервера —
// каждый её запрос (и редиректы) проверяется assertPublicHttpUrl, как обычные
// загрузки. Медиа и шрифты не грузим — быстрее и легче.
//
// Серверный модуль.
import { existsSync } from "node:fs";
import path from "node:path";

import { looksGeoBlocked } from "@/lib/geoBlock";
import { assertPublicHttpUrl, proxyUrl, resolveHost } from "@/lib/safe-fetch";

/** blocked — сайт закрыт для страны сервера (и через прокси тоже, если он
 *  задан): картинка — блок-страница, не референс. proxied — снято через прокси. */
export type Shot = { image: string; text: string; title: string; blocked: boolean; proxied: boolean };

const VIEWPORT = { width: 1280, height: 800 };
const NAV_TIMEOUT = 15_000;

let cachedPath: string | null | undefined;

/** Путь к браузеру или null — скриншоты недоступны. */
export function chromePath(): string | null {
  if (cachedPath !== undefined) return cachedPath;
  if (process.env.TZ_SCREENSHOTS === "0") return (cachedPath = null);
  const env = process.env.CHROME_PATH?.trim();
  if (env) return (cachedPath = existsSync(env) ? env : null);
  const names = process.platform === "win32" ? [] : ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"];
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    for (const n of names) {
      const p = path.join(dir, n);
      if (existsSync(p)) return (cachedPath = p);
    }
  }
  if (process.platform === "win32") {
    for (const p of [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    ])
      if (existsSync(p)) return (cachedPath = p);
  }
  return (cachedPath = null);
}

type Browser = import("puppeteer-core").Browser;
type Px = { server: string; username?: string; password?: string };

/** Прокси для Chrome из FETCH_PROXY_URL (страна — geo оффера). */
function proxyFor(geo?: string | null): Px | null {
  const u = proxyUrl(geo);
  if (!u) return null;
  return { server: `${u.hostname}:${u.port || "80"}`, username: decodeURIComponent(u.username) || undefined, password: decodeURIComponent(u.password) || undefined };
}

async function launch(exe: string, px: Px | null, rules: string[]): Promise<Browser | null> {
  try {
    const puppeteer = (await import("puppeteer-core")).default;
    return await puppeteer.launch({
      executablePath: exe,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--mute-audio",
        // Фоновые запросы Chrome (обновления, Google) — мимо: через прокси трафик платный.
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--no-first-run",
        "--no-default-browser-check",
        ...(px ? [`--proxy-server=${px.server}`] : []),
        ...(!px && rules.length ? [`--host-resolver-rules=${rules.join(", ")}`] : []),
      ],
    });
  } catch (e) {
    console.warn("[tz/screenshot] браузер не запустился:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Открыть браузер на время fn; shoot(url) — скриншот первого экрана и видимый
 * текст. Браузер закрывается в любом случае. Нет браузера — shoot всегда null.
 * opts.geo — страна оффера: через прокси этой страны, если сайт закрыт.
 */
export async function withScreenshots<T>(
  urls: string[],
  fn: (shoot: (url: string) => Promise<Shot | null>) => Promise<T>,
  opts: { geo?: string | null } = {},
): Promise<T> {
  const exe = chromePath();
  if (!exe || !urls.length) return fn(async () => null);
  const px = proxyFor(opts.geo);
  // Домены страниц резолвим через DoH, как safe-fetch: системный DNS провайдера
  // подменяет адреса казино-сайтов (блок-страница с чужим сертификатом).
  const rules: string[] = [];
  await Promise.all(
    [...new Set(urls.map((u) => { try { return new URL(u).hostname; } catch { return ""; } }).filter(Boolean))].map(async (h) => {
      const ip = (await resolveHost(h).catch(() => []))[0];
      if (ip) for (const name of new Set([h, h.replace(/^www\./, ""), `www.${h.replace(/^www\./, "")}`])) rules.push(`MAP ${name} ${ip}`);
    }),
  );
  const direct = await launch(exe, null, rules);
  if (!direct) return fn(async () => null);
  // Браузер через прокси — только если понадобился.
  let proxied: Promise<Browser | null> | null = null;
  const viaProxy = () => (proxied ??= launch(exe, px, rules));

  const hostOk = new Map<string, Promise<boolean>>();
  const allowed = (u: URL) => {
    let p = hostOk.get(u.host);
    if (!p) {
      p = assertPublicHttpUrl(u.toString()).then(
        () => true,
        () => false,
      );
      hostOk.set(u.host, p);
    }
    return p;
  };
  const shootOn = async (browser: Browser, url: string, auth: Px | null): Promise<Shot | null> => {
    const page = await browser.newPage();
    try {
      if (auth?.username) await page.authenticate({ username: auth.username, password: auth.password ?? "" });
      await page.setViewport(VIEWPORT);
      await page.setRequestInterception(true);
      page.on("request", (req) => {
        void (async () => {
          try {
            const u = new URL(req.url());
            if (u.protocol === "data:" || u.protocol === "blob:") return req.continue();
            if (u.protocol !== "http:" && u.protocol !== "https:") return req.abort();
            const t = req.resourceType();
            if (t === "media" || t === "font") return req.abort();
            return (await allowed(u)) ? req.continue() : req.abort();
          } catch {
            return req.abort().catch(() => {});
          }
        })();
      });
      await assertPublicHttpUrl(url);
      let status = 0;
      try {
        status = (await page.goto(url, { waitUntil: "networkidle2", timeout: NAV_TIMEOUT }))?.status() ?? 0;
      } catch {
        // Долгая догрузка (чаты, аналитика) — снимаем то, что уже отрисовалось.
      }
      await new Promise((r) => setTimeout(r, 1200));
      const [buf, text, title] = await Promise.all([
        page.screenshot({ type: "jpeg", quality: 72 }),
        page.evaluate(() => (document.body?.innerText ?? "").replace(/\s+\n/g, "\n").slice(0, 3000)).catch(() => ""),
        page.title().catch(() => ""),
      ]);
      // Страница ошибки браузера (сертификат, DNS, недоступен, прокси) — не сайт.
      if (page.url().startsWith("chrome-error://") || /NET::ERR_|ERR_[A-Z_]{6,}/.test(text)) return null;
      const bytes = Buffer.from(buf);
      // Пустой экран (белый/чёрный ~ до 15 КБ) — не референс.
      if (bytes.length < 15_000 && !text.trim()) return null;
      const blocked = status === 403 || status === 451 || looksGeoBlocked(text, title);
      return { image: `data:image/jpeg;base64,${bytes.toString("base64")}`, text, title, blocked, proxied: !!auth || browser !== direct };
    } catch {
      return null;
    } finally {
      await page.close().catch(() => {});
    }
  };
  const shoot = async (url: string): Promise<Shot | null> => {
    const first = await shootOn(direct, url, null);
    if (first && !first.blocked) return first;
    if (!px) return first;
    const b = await viaProxy();
    const second = b ? await shootOn(b, url, px) : null;
    if (second && !second.blocked) return second;
    return first ?? second;
  };
  try {
    return await fn(shoot);
  } finally {
    await direct.close().catch(() => {});
    // TS сужает proxied до null: присваивается внутри замыкания viaProxy.
    const b = await (proxied as Promise<Browser | null> | null)?.catch(() => null);
    await b?.close().catch(() => {});
  }
}
