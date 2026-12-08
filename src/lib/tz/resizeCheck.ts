// Проверка ресайзов по ТЗ: какие пункты имеет смысл требовать от размера и как
// коротко сказать человеку, что с ним не так. Мастер проверяется целиком; ресайз —
// только по тому, что продаёт и что требует закон: тексты, оффер, юр. строка.
// На мелких размерах (меньшая сторона < 400 px) заголовок и подзаголовок можно
// опустить — так делает и генерация (TINY-TARGET), и раскладка слоями; оффер,
// кнопку и юр. строку — нельзя.
import { compactOffer, isMicroStrip } from "@/lib/bannerPoster";
import type { TzBanner, TzRequirement } from "./understand";

/** Тот же порог, что TINY-TARGET в /api/generate-image. */
export const isTinySize = (s: { w: number; h: number }) => Math.min(s.w, s.h) < 400;

const norm = (t: string) => t.toLowerCase().replace(/[\s .,!?:;«»"'“”„-]+/g, " ").trim();

/** Пункт для ресайза; alt — допустимая короткая форма точного текста («300K ₸ + 100 FS» на 320×50). */
export type ResizeRequirement = TzRequirement & { alt?: string };

/**
 * Пункты ТЗ, по которым проверяем ресайз этого размера. На мелких размерах оффер с числами
 * можно сжать так, как это делает раскладка (compactOffer), — это не нарушение ТЗ.
 */
export function resizeRequirements(reqs: TzRequirement[], banner: Pick<TzBanner, "headline" | "sub" | "cta"> | undefined, size: { w: number; h: number }): ResizeRequirement[] {
  const critical = reqs.filter((r) => r.kind !== "format" && (!!r.exact || r.kind === "text" || r.kind === "offer" || r.kind === "legal"));
  if (!isTinySize(size)) return critical;
  const withAlt = critical.map((r): ResizeRequirement => {
    const alt = r.exact && /\d/.test(r.exact) ? compactOffer(r.exact) : "";
    return alt && alt !== r.exact ? { ...r, alt } : r;
  });
  // Мелкая полоса ради читаемого оффера может убрать дисклеймер, лого и кнопку —
  // требуем только оффер.
  if (isMicroStrip(size)) return withAlt.filter((r) => r.kind === "offer" || (!!r.exact && /\d/.test(r.exact)));
  if (!banner) return withAlt;
  const optional = [banner.headline, banner.sub].map((t) => norm(t ?? "")).filter(Boolean);
  const cta = norm(banner.cta ?? "");
  return withAlt.filter((r) => {
    if (r.kind !== "text" || !r.exact) return true;
    const e = norm(r.exact);
    return e === cta || !optional.includes(e);
  });
}

export type ResizeCheckResult = {
  results: { id: string; ok: boolean; note: string }[];
  faceCovered: boolean;
  extra?: string[];
  cutOff?: boolean;
};

/** Замечания к ресайзу по-русски, коротко; пусто — размер по ТЗ. */
export function resizeIssues(check: ResizeCheckResult, reqs: TzRequirement[]): string[] {
  const out: string[] = [];
  for (const r of check.results) {
    if (r.ok) continue;
    const q = reqs.find((x) => x.id === r.id);
    if (!q) continue;
    out.push(q.exact ? `нет «${q.exact}»` : q.kind === "legal" ? "нет юр. строки" : q.text);
  }
  if (check.cutOff) out.push("надпись обрезана краем или не читается");
  if (check.faceCovered) out.push("надпись закрывает лицо");
  for (const x of check.extra ?? []) out.push(`лишнее обещание «${x}»`);
  return out;
}
