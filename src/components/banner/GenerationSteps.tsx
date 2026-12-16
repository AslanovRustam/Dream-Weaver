"use client";

import { useMemo } from "react";

import { useT } from "@/lib/i18n";

/**
 * Что показывать, пока идёт генерация.
 *
 * Ожидание в 20–40 секунд без слов читается как зависший экран, а честное
 * «ждём ответа провайдера» ничего не добавляет: повлиять человек всё равно не
 * может. Поэтому рассказываем, из чего складывается картинка, — по-человечески
 * и без ложной точности: это не настоящие этапы, и выдавать их за прогресс мы
 * не пытаемся, оттого и счётчик секунд рядом.
 */
// Ключи banner.steps.fun.s0…s9 — тексты в словаре.
const STEPS: string[] = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"];

export function GenerationSteps({
  seconds,
  done,
  total,
  phase,
}: {
  seconds: number;
  /** Мастер по слоям: «scene» — рисуем сцену, «layers» — раскладываем на слои и собираем. */
  phase?: "scene" | "layers" | null;
  /** Сколько вариантов уже готово (для пачки). */
  done: number;
  /** Сколько всего заказали. 1 — обычная одиночная генерация. */
  total: number;
}) {
  // Порядок свой на каждый запуск: одна и та же вереница фраз на третьей
  // генерации подряд начинает раздражать. Секунды уже тикают снаружи, своего
  // таймера заводить не нужно.
  const t = useT();
  const order = useMemo(() => [...STEPS].sort(() => Math.random() - 0.5), []);
  const line = t(`banner.steps.fun.${order[Math.floor(seconds / 5) % order.length]}`);

  // Этапы мастера по слоям — настоящие: второй идёт минуты, без них экран выглядит зависшим.
  if (phase)
    return (
      <>
        <p className="text-sm font-medium text-foreground">
          {phase === "scene" ? line : t("banner.steps.layering")}
        </p>
        <p className="text-xs text-muted-foreground">
          {phase === "scene" ? t("banner.steps.step1") : t("banner.steps.step2")}
          {total > 1 ? ` · ${t("banner.steps.doneOfLower", { done, total })}` : ""} · {t("banner.steps.sec", { n: seconds })}
        </p>
      </>
    );

  return (
    <>
      <p className="text-sm font-medium text-foreground">{line}</p>
      <p className="text-xs text-muted-foreground">
        {total > 1 ? `${t("banner.steps.doneOf", { done, total })} · ` : ""}
        {seconds >= 40 ? t("banner.steps.slow", { n: seconds }) : t("banner.steps.usual", { n: seconds })}
      </p>
    </>
  );
}
