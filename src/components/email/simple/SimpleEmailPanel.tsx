"use client";

// Простой режим генератора писем: ТЗ в любом виде → «Создать». Движок ТЗ
// (src/lib/tz, план — plans/email.ts) решает шаблон, тему, тексты, цвета и
// картинку. Здесь — одна лента: ввод → ход работы → вопросы (если есть) →
// «Как я понял ТЗ» → итог: правки словами, выгрузка, другие инструменты.
// Оркестровка — в EmailGenApp.
import type { ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { AutoSteps } from "@/components/simple/AutoSteps";
import { CheckOutcome } from "@/components/simple/CheckOutcome";
import { NextTools } from "@/components/simple/NextTools";
import { TzEditBox } from "@/components/simple/TzEditBox";
import { TzInputBox, tzExample, type TzExample } from "@/components/simple/TzInputBox";
import { useT } from "@/lib/i18n";
import { emailTemplateName } from "@/lib/i18n/labels";
import { JobRow, TzJobCard } from "@/components/simple/TzJobCard";
import { TzPlanGate } from "@/components/simple/TzPlanGate";
import type { TzCheck, TzRunInput, TzUnderstood } from "@/lib/tz/client";
import { templateOf, type EmailPlan } from "./emailAuto";

export type EmailAutoPhase = "reading" | "gate" | "building" | "hero" | "checking" | "done" | "error";

export type EmailAutoState = {
  phase: EmailAutoPhase;
  error?: string;
  /** На каком шаге оборвалось (ошибка или перезагрузка). */
  errorAt?: EmailAutoPhase;
  /** Исходный ввод (с уточнениями и правками) — для повтора, правок и передачи дальше. */
  input?: TzRunInput;
  u?: TzUnderstood;
  plan?: EmailPlan;
  /** Живой журнал: строки движка ТЗ и свои шаги. */
  log?: string[];
  /** Нужна ли сгенерированная картинка (галочка в вводе). */
  wantHero: boolean;
  /** Картинку берём из ТЗ как есть — генерации нет. */
  heroFromTz?: boolean;
  /** Картинка не получилась — письмо всё равно готово, с шапкой-брендом. */
  heroError?: string;
  /** Что дописали в письмо сами: обязательные строки ТЗ, которых не было в текстах. */
  added?: string[];
  check?: TzCheck;
  /** «Принять как есть» в итоге проверки картинки. */
  accepted?: boolean;
};

const EXAMPLES: TzExample[] = ["welcome", "reactivation", "tournament", "match"].map((id) => tzExample(`simple.examples.email.${id}`));

/** Правка про картинку, а не про тексты письма. */
export const isImageEdit = (t: string) =>
  /картин|изображ|зображ|рисун|малюн|персонаж|сцен|визуал|візуал|фото|шапк|баннер|банер|hero|image|picture|photo|character|scene|visual/i.test(t) ||
  (/фон|background/i.test(t) && !/письм|лист|текст|кнопк|email|text|button/i.test(t));

export function SimpleEmailPanel({
  auto,
  busy,
  estimate,
  heroPrice,
  heroImage,
  result,
  onRun,
  onRetry,
  onGateRun,
  onGateEdit,
  onEdit,
  onRegenHero,
  onAccept,
}: {
  auto: EmailAutoState | null;
  busy: boolean;
  estimate: string;
  heroPrice: number;
  /** Картинка готового письма — уходит в другие инструменты. */
  heroImage?: string;
  /** Выгрузка готового письма. */
  result?: ReactNode;
  onRun: (input: TzRunInput) => void;
  onRetry: () => void;
  onGateRun: (clarifications: string) => void;
  onGateEdit: () => void;
  onEdit: (text: string) => void;
  onRegenHero: () => void;
  onAccept: () => void;
}) {
  const t = useT();
  const plan = auto?.plan;
  const u = auto?.u;
  const steps = [
    { id: "reading", label: t("simple.email.step.reading") },
    { id: "building", label: t("simple.email.step.building") },
    ...(auto?.heroFromTz
      ? [{ id: "hero", label: t("simple.email.step.heroFromTz") }]
      : auto?.wantHero && (!plan || plan.heroPrompt)
        ? [{ id: "hero", label: t("simple.email.step.hero") }]
        : []),
    { id: "checking", label: t("simple.email.step.checking") },
  ];
  const current = !auto || auto.phase === "done" ? null : auto.phase === "error" ? (auto.errorAt ?? "reading") : auto.phase;
  const tpl = plan ? templateOf(plan) : null;
  const done = auto?.phase === "done";
  const heroIds = plan?.heroRequirementIds ?? [];
  const heroCheck: TzCheck | null =
    auto?.check && heroIds.length
      ? { results: auto.check.results.filter((r) => heroIds.includes(r.id)), faceCovered: auto.check.faceCovered }
      : null;

  return (
    <div className="flex flex-col gap-5">
      <TzInputBox
        tool="email"
        examples={EXAMPLES}
        busy={busy}
        estimate={estimate}
        placeholder={t("simple.email.placeholder")}
        options={[{ id: "hero", label: t("simple.email.optHero"), default: true }]}
        onRun={onRun}
      />

      {auto && auto.phase !== "gate" ? (
        <AutoSteps
          steps={steps}
          current={current}
          done={done}
          error={auto.phase === "error" ? auto.error : undefined}
          log={auto.log}
          onRetry={auto.input || auto.u ? onRetry : undefined}
        />
      ) : null}

      {auto?.phase === "gate" && u && plan ? (
        <TzPlanGate
          u={u}
          cost={auto.wantHero && plan.heroPrompt && !plan.heroFromImageId ? heroPrice : null}
          costNote={auto.wantHero && plan.heroPrompt ? t("simple.email.costNote") : undefined}
          busy={busy}
          onRun={onGateRun}
          onEdit={onGateEdit}
        >
          {tpl ? (
            <div>
              <span className="text-muted-foreground">{t("simple.common.row.template")}: </span>
              {emailTemplateName(tpl.id, tpl.name)}
              {plan.templateWhy ? ` — ${plan.templateWhy}` : ""}
            </div>
          ) : null}
          {plan.subject ? (
            <div>
              <span className="text-muted-foreground">{t("simple.email.row.subject")}: </span>
              {plan.subject}
            </div>
          ) : null}
          {plan.preheader ? (
            <div>
              <span className="text-muted-foreground">{t("simple.email.row.preheader")}: </span>
              {plan.preheader}
            </div>
          ) : null}
        </TzPlanGate>
      ) : null}

      {u && plan ? (
        <TzJobCard
          u={u}
          check={auto?.check}
          rows={
            <>
              {tpl ? (
                <JobRow label={t("simple.common.row.template")}>
                  {emailTemplateName(tpl.id, tpl.name)}
                  {plan.templateWhy ? ` — ${plan.templateWhy}` : ""}
                </JobRow>
              ) : null}
              {plan.subject ? <JobRow label={t("simple.email.row.subject")}>{plan.subject}</JobRow> : null}
              {plan.preheader ? <JobRow label={t("simple.email.row.preheader")}>{plan.preheader}</JobRow> : null}
              {plan.offerLine ? <JobRow label={t("simple.email.row.offer")}>{plan.offerLine}</JobRow> : null}
              {plan.ctaText ? (
                <JobRow label={t("simple.common.row.cta")}>
                  {plan.ctaText}
                  {plan.ctaUrl ? <span className="break-all text-muted-foreground"> → {plan.ctaUrl}</span> : null}
                </JobRow>
              ) : null}
              <JobRow label={t("simple.email.row.image")}>
                {auto?.heroFromTz
                  ? t("simple.email.image.fromTz")
                  : !auto?.wantHero
                    ? t("simple.email.image.none")
                    : plan.heroPrompt
                      ? t("simple.email.image.ai")
                      : t("simple.email.image.notNeeded")}
              </JobRow>
            </>
          }
        >
          {auto?.added?.length ? (
            <div className="text-xs">
              <div className="mb-1 text-muted-foreground">{t("simple.email.added")}</div>
              <ul className="list-disc pl-4">
                {auto.added.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {auto?.heroError ? (
            <p className="text-xs text-destructive">{t("simple.email.heroError", { error: auto.heroError })}</p>
          ) : null}
        </TzJobCard>
      ) : null}

      {done && u && heroCheck ? (
        <CheckOutcome
          check={heroCheck}
          requirements={u.job.requirements}
          retryCost={heroPrice}
          busy={busy}
          accepted={auto?.accepted}
          onRetry={onRegenHero}
          onAccept={onAccept}
        />
      ) : null}

      {done && u && plan ? (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-background/40 p-3">
          <div className="ds-h4">{t("simple.email.ready")}</div>
          <TzEditBox
            busy={busy}
            onEdit={onEdit}
            placeholder={t("simple.email.editPlaceholder")}
            examples={[t("simple.email.ex1"), t("simple.email.ex2"), t("simple.email.ex3"), t("simple.email.ex4")]}
            costLabel={t("simple.email.editCost", { n: heroPrice })}
          />
          {plan.heroPrompt && !auto?.heroFromTz ? (
            <button
              type="button"
              disabled={busy}
              onClick={onRegenHero}
              className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition hover:border-white/25 hover:bg-white/10 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 text-accent-green" />}
              {auto?.wantHero && !auto.heroError ? t("simple.email.otherImage") : t("simple.email.drawImage")} · {t("simple.cr", { n: heroPrice })}
            </button>
          ) : null}
          {result}
          {auto?.input ? <NextTools from="email" understood={u} input={auto.input} image={heroImage || undefined} only={["banner", "landing", "campaign"]} /> : null}
        </div>
      ) : null}
    </div>
  );
}
