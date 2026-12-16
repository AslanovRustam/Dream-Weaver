"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, Info } from "lucide-react";

import { HERO_MAX_BYTES, HERO_RETINA_WIDTH, HERO_WIDTH } from "@/lib/emailHeroRules";
import { useT } from "@/lib/i18n";

type Hint = { level: "warn" | "info"; text: string };

/** Same checks as checkHeroImage() in lib/emailHeroRules, worded in the UI language. */
function heroHints(m: { width: number; height: number; bytes: number }, t: (k: string, v?: Record<string, string | number>) => string): Hint[] {
  const hints: Hint[] = [];
  const ratio = m.width / Math.max(1, m.height);
  if (m.width < HERO_WIDTH) {
    hints.push({ level: "warn", text: t("email.heroRules.widthLow", { w: m.width, min: HERO_WIDTH, retina: HERO_RETINA_WIDTH }) });
  } else if (m.width < HERO_RETINA_WIDTH) {
    hints.push({ level: "info", text: t("email.heroRules.widthRetina", { w: m.width, retina: HERO_RETINA_WIDTH }) });
  }
  if (ratio < 1.2) hints.push({ level: "warn", text: t("email.heroRules.square") });
  else if (ratio > 3.2) hints.push({ level: "info", text: t("email.heroRules.narrow") });
  if (m.bytes > HERO_MAX_BYTES) {
    hints.push({
      level: "warn",
      text: t("email.heroRules.heavy", { kb: Math.round(m.bytes / 1024), max: Math.round(HERO_MAX_BYTES / 1024) }),
    });
  }
  return hints;
}

/**
 * Требования к hero-баннеру и мягкая проверка загруженного.
 *
 * Ничего не блокирует: баннер «не по правилам» письмо не ломает, он просто
 * хуже выглядит у части получателей — решать человеку. Пока картинки нет,
 * список требований свёрнут: он нужен тому, кто идёт её готовить, и мешает
 * тому, кто просто нажмёт «Сгенерировать».
 */
export function HeroRules({
  meta,
  saved,
  busy,
}: {
  meta: { width: number; height: number; bytes: number } | null;
  /** Вес до и после автоматического сжатия, если оно понадобилось. */
  saved?: { before: number; after: number } | null;
  busy?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const hints = meta ? heroHints(meta, t) : [];
  const rules = [
    t("email.heroRules.rule0"),
    t("email.heroRules.rule1"),
    t("email.heroRules.rule2", { kb: Math.round(HERO_MAX_BYTES / 1024) }),
    t("email.heroRules.rule3"),
  ];

  return (
    <div className="mt-2">
      {busy ? <p className="ds-caption">{t("email.heroRules.compressing")}</p> : null}

      {meta && !busy ? (
        <p className="ds-caption">
          {t("email.heroRules.size", { w: meta.width, h: meta.height, kb: Math.round(meta.bytes / 1024) })}
          {saved ? (
            <span className="text-accent-green">
              {t("email.heroRules.compressedFrom", { kb: Math.round(saved.before / 1024) })}
            </span>
          ) : null}
        </p>
      ) : null}

      {hints.map((h) => (
        <p
          key={h.text}
          className={`mt-1 flex items-start gap-1.5 ds-caption ${h.level === "warn" ? "text-amber-400" : ""}`}
        >
          {h.level === "warn" ? (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{h.text}</span>
        </p>
      ))}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-1 flex items-center gap-1 ds-caption transition hover:text-foreground"
      >
        {t("email.heroRules.recs")}
        <ChevronDown className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
          {rules.map((r) => (
            <li key={r} className="ds-caption">
              {r}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
