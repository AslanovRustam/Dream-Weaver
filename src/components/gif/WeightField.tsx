"use client";

// Лимит веса GIF перед сборкой: число в КБ (понимает и «0,5 МБ»). Пусто — из ТЗ или по сети.
import { useLocale, useT } from "@/lib/i18n";
import { cappedKb, GIF_NETWORK_BY_ID, type GifCheck, type GifNetwork } from "@/lib/gifNetworks";
import { GIF_KB_MAX, GIF_KB_MIN, parseKb } from "@/lib/gifWeight";

const QUICK = [100, 150, 200, 500];

type T = (path: string, vars?: Record<string, string | number>) => string;

/** kbLabel из lib на языке интерфейса: «150 КБ», «0,5 МБ» / «0.5 MB». */
export function kbText(t: T, kb: number, locale?: string): string {
  if (kb >= 1024 && kb % 512 === 0) {
    const n = String(kb / 1024);
    return t("gif.units.mb", { n: locale === "en" ? n : n.replace(".", ",") });
  }
  return t("gif.units.kb", { n: kb });
}

/** Название, подсказка и правила сети (в т. ч. после withLimit) на языке интерфейса — по id сети. */
export function netText(t: T, net: GifNetwork, locale?: string): { label: string; hint: string; rules: string } {
  const base = GIF_NETWORK_BY_ID.get(net.id) ?? net;
  const limited = net.maxBytes !== base.maxBytes;
  const limit = kbText(t, Math.round(net.maxBytes / 1024), locale);
  const own = t(`gif.net.${net.id}.label`);
  const hint = t(`gif.net.${net.id}.hint`);
  if (net.id === "google")
    return {
      label: limited ? t("gif.net.googleLimit", { label: own, limit }) : own,
      hint,
      rules: t("gif.net.google.rules", { limit: limited ? limit : kbText(t, 150, locale) }),
    };
  return {
    label: limited ? t("gif.net.limit", { limit }) : own,
    hint,
    rules: limited ? t("gif.net.limitRules", { limit }) : t(`gif.net.${net.id}.rules`),
  };
}

/** Пункт чек-листа сети (lib/gifNetworks checkGif) на языке интерфейса; незнакомый — как есть. */
export function checkText(t: T, c: GifCheck): string {
  const l = c.label;
  let m: RegExpMatchArray | null;
  if ((m = l.match(/^Размер (\d+)×(\d+) — из списка сети$/))) return t("gif.check.sizeOk", { w: m[1], h: m[2] });
  if ((m = l.match(/^Размер (\d+)×(\d+) — сеть такой не принимает$/))) return t("gif.check.sizeBad", { w: m[1], h: m[2] });
  if ((m = l.match(/^Вес (\d+) КБ — без лимита$/))) return t("gif.check.weightFree", { kb: m[1] });
  if ((m = l.match(/^Вес (\d+) КБ из (\d+) КБ$/))) return t("gif.check.weight", { kb: m[1], max: m[2] });
  if (l.startsWith("Повторы бесконечные")) return t("gif.check.loopsInfinite");
  if ((m = l.match(/^Анимация ([\d.]+) с из (\d+) с$/))) return t("gif.check.duration", { s: m[1], max: m[2] });
  if ((m = l.match(/^Кадр от (\d+) мс \(([\d.]+) кадр\/с, нужно < 5\)$/))) return t("gif.check.frame", { ms: m[1], fps: m[2] });
  return l;
}

export function WeightField({
  value,
  onChange,
  placeholder,
  net,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Что будет, если не заполнять: «из ТЗ», «150». */
  placeholder: string;
  /** Сеть известна — предупреждаем, если она столько не примет. */
  net?: GifNetwork;
  disabled?: boolean;
}) {
  const t = useT();
  const { locale } = useLocale();
  const kb = parseKb(value);
  const bad = value.trim() !== "" && kb === null;
  const cap = net ? cappedKb(net, kb) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <label className="flex items-center gap-2">
          {t("gif.weight.label")}
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            // В меню буквы — это поиск по пунктам; здесь печатаем. Escape меню закрывает.
            onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={bad}
            className={`w-24 rounded-lg border bg-background/40 px-2 py-1 text-sm outline-none focus:border-foreground/40 ${bad ? "border-[color:var(--status-error)]" : "border-border"}`}
          />
        </label>
        {QUICK.map((n) => (
          <button
            key={n}
            type="button"
            disabled={disabled}
            aria-pressed={kb === n}
            onClick={() => onChange(kb === n ? "" : String(n))}
            className={`rounded-full border px-2 py-0.5 text-xs transition ${kb === n ? "border-accent-green bg-accent-green/15" : "border-border text-muted-foreground hover:bg-white/5"}`}
          >
            {n}
          </button>
        ))}
      </div>
      {bad ? (
        <p className="text-xs text-[color:var(--status-error)]">
          {t("gif.weight.bad", { min: GIF_KB_MIN, max: GIF_KB_MAX / 1024 })}
        </p>
      ) : cap && kb ? (
        <p className="text-xs text-muted-foreground">
          {t("gif.weight.cap", { net: netText(t, net!, locale).label, cap: kbText(t, cap, locale) })}
        </p>
      ) : null}
    </div>
  );
}
