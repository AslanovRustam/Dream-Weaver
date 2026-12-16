"use client";

// Простой режим плейбла и лендинга на сцене — одним потоком рядом с живым
// превью: ТЗ → ход работы (с живым журналом) → план и цена перед дорогим
// запуском → «Как я понял ТЗ» с решениями по сцене → ссылка по кнопке,
// правка словами и «дальше по этому ТЗ». Оркестровка — в SceneStudio.
import type { ReactNode } from "react";
import { FileText, X } from "lucide-react";

import { AutoSteps } from "@/components/simple/AutoSteps";
import { NextTools } from "@/components/simple/NextTools";
import { TzEditBox } from "@/components/simple/TzEditBox";
import { TzInputBox, tzExample, type TzExample } from "@/components/simple/TzInputBox";
import { useT } from "@/lib/i18n";
import { sceneName } from "@/lib/i18n/labels";
import { JobRow, TzJobCard } from "@/components/simple/TzJobCard";
import { TzPlanGate } from "@/components/simple/TzPlanGate";
import type { TzRunInput, TzUnderstood } from "@/lib/tz/client";
import { NETWORK_BY_ID } from "@/lib/scenes/networks";
import { sceneMeta } from "@/lib/scenes/presets";
import type { PlayablePlan } from "./scenePlan";

export type SceneAutoPhase = "reading" | "planning" | "review" | "art" | "done" | "error";

export type SceneAutoState = {
  phase: SceneAutoPhase;
  error?: string;
  u?: TzUnderstood;
  plan?: PlayablePlan;
  /** Рисовать ли графику ИИ (галочка). */
  art: boolean;
  /** Исходный ввод — для повтора, правок и передачи в другие инструменты. */
  input?: TzRunInput;
  /** Ответы на вопросы и правки — уже дописаны к ТЗ. */
  clar?: string;
  /** Что решил отправитель передачи (лендинг-хаб): сцена, тексты. */
  decided?: Record<string, unknown>;
  /** ТЗ пришло из другого инструмента уже понятым. */
  fromHub?: boolean;
  /** Живой журнал работы. */
  log: string[];
  /** Цена запуска по плану (в воротах). */
  cost?: number;
  /** Решение уже разложено в черновик — повтор начинается с графики. */
  applied?: boolean;
  interrupted?: boolean;
  /** Восстановлено посреди графики — ждём серверную сборку. */
  resumed?: boolean;
};

const EXAMPLES_PLAYABLE: TzExample[] = ["aviator", "wheel", "penalty", "safe"].map((id) => tzExample(`simple.examples.playable.${id}`));

const EXAMPLES_LANDING: TzExample[] = ["wheel", "penalty", "scratch", "plinko"].map((id) => tzExample(`simple.examples.scene.${id}`));

/** Решения по сцене — строками: в карточке «Как я понял ТЗ» и в плане перед запуском. */
function PlanRows({ plan, landing }: { plan: PlayablePlan; landing: boolean }) {
  const t = useT();
  return (
    <>
      <JobRow label={t("simple.scene.row.scene")}>
        {sceneName(plan.scene, sceneMeta(plan.scene).label)}
        {plan.why ? ` — ${plan.why}` : ""}
      </JobRow>
      {plan.headline ? <JobRow label={t("simple.common.row.headline")}>{plan.headline.replace(/\n/g, " ")}</JobRow> : null}
      {plan.cta ? <JobRow label={t("simple.common.row.cta")}>{plan.cta}</JobRow> : null}
      {plan.amount ? (
        <JobRow label={t("simple.scene.row.win")}>
          {plan.bonusLabel ? `${plan.bonusLabel} ` : ""}
          {plan.amount.toLocaleString("ru-RU")} {plan.unit}
        </JobRow>
      ) : null}
      {plan.prizes.length ? (
        <JobRow label={t("simple.scene.row.sectors")}>{plan.prizes.map((p, i) => (i === plan.winPrize ? `[${p}]` : p)).join(" · ")}</JobRow>
      ) : null}
      {plan.theme ? <JobRow label={t("simple.scene.row.theme")}>{plan.theme}</JobRow> : null}
      {!landing && plan.networks.length ? (
        <JobRow label={t("simple.scene.row.networks")}>{plan.networks.map((n) => NETWORK_BY_ID.get(n)?.label ?? n).join(", ")}</JobRow>
      ) : null}
    </>
  );
}

export function SimpleScenePanel({
  tool,
  auto,
  busy,
  landing,
  estimate,
  log,
  onRun,
  onGateRun,
  onReset,
  onRetry,
  onEdit,
  editCost,
  onCancelArt,
  artPanel,
  nextImage,
  clickUrl,
  onClickUrl,
  urlRequired,
}: {
  tool: string;
  auto: SceneAutoState | null;
  busy: boolean;
  landing: boolean;
  estimate: string;
  /** Журнал для текущего шага: строки движка + ход графики. */
  log: string[];
  onRun: (input: TzRunInput) => void;
  /** «Запускаем» в плане: clarifications — ответы на вопросы. */
  onGateRun: (clarifications: string) => void;
  /** «Новое ТЗ» / «Поправить ТЗ» — назад к вводу (текст ТЗ сохранён). */
  onReset: () => void;
  onRetry: () => void;
  onEdit: (text: string) => void;
  editCost: string;
  onCancelArt: () => void;
  /** Сборка графики с ошибками — повтор по деталям. */
  artPanel?: ReactNode;
  /** Готовый фон — уходит в другие инструменты референсом. */
  nextImage?: string;
  clickUrl: string;
  onClickUrl: (v: string) => void;
  urlRequired: boolean;
}) {
  const t = useT();
  const plan = auto?.plan;
  const u = auto?.u;
  const steps = [
    { id: "reading", label: auto?.fromHub ? t("simple.scene.step.fromHub") : t("simple.common.reading") },
    { id: "planning", label: t("simple.scene.step.planning") },
    ...((auto?.art ?? true) ? [{ id: "art", label: landing ? t("simple.scene.step.artLanding") : t("simple.scene.step.art") }] : []),
  ];
  const current =
    !auto || auto.phase === "done" ? null : auto.phase === "error" ? (auto.applied ? "art" : plan ? "planning" : "reading") : auto.phase === "review" ? "planning" : auto.phase;

  if (!auto)
    return (
      <TzInputBox
        tool={tool}
        examples={landing ? EXAMPLES_LANDING : EXAMPLES_PLAYABLE}
        busy={busy}
        estimate={estimate}
        placeholder={t("simple.scene.placeholder")}
        options={[
          {
            id: "art",
            label: landing ? t("simple.scene.optArtLanding") : t("simple.scene.optArt"),
            default: true,
          },
        ]}
        onRun={onRun}
      />
    );

  const brief = auto.input?.text.trim() || u?.job.summary || "";
  return (
    <div className="flex flex-col gap-4">
      {/* ТЗ свёрнуто в строку — дальше один поток: ход, план, результат. */}
      <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{brief || t("simple.scene.tz")}</span>
        <button
          type="button"
          disabled={busy}
          onClick={onReset}
          className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground transition hover:text-foreground disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" /> {t("simple.common.newTz")}
        </button>
      </div>

      {auto.phase === "review" && u && plan ? (
        <TzPlanGate
          u={u}
          cost={auto.cost ?? null}
          costNote={auto.art ? (landing ? t("simple.scene.costLanding") : t("simple.scene.cost")) : t("simple.scene.costFree")}
          busy={busy}
          onRun={onGateRun}
          onEdit={onReset}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <PlanRows plan={plan} landing={landing} />
          </dl>
        </TzPlanGate>
      ) : (
        <AutoSteps
          steps={steps}
          current={current}
          done={auto.phase === "done"}
          error={auto.phase === "error" ? auto.error : undefined}
          log={log}
          onRetry={auto.phase === "error" ? onRetry : undefined}
          retryLabel={auto.interrupted ? t("simple.common.continue") : t("simple.common.retry")}
        />
      )}
      {auto.phase === "art" ? (
        <button type="button" onClick={onCancelArt} className="-mt-2 w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          {t("simple.scene.cancelArt")}
        </button>
      ) : null}

      {artPanel}

      {plan && auto.phase !== "review" ? (
        <div className="flex flex-col gap-1.5">
          <label className="ds-caption">{t("simple.scene.clickUrl")}{urlRequired ? " *" : ""}</label>
          <input
            type="url"
            value={clickUrl}
            onChange={(e) => onClickUrl(e.target.value)}
            placeholder={t("simple.scene.clickUrlPlaceholder")}
            className="h-11 w-full rounded-lg border border-border bg-elevated px-3 text-sm outline-none focus:border-accent-green"
          />
          <p className="ds-caption">
            {auto.phase === "done"
              ? landing
                ? t("simple.scene.doneLanding")
                : t("simple.scene.donePlayable")
              : t("simple.scene.previewUpdating")}
          </p>
        </div>
      ) : null}

      {auto.phase === "done" && plan ? (
        <TzEditBox
          onEdit={onEdit}
          busy={busy}
          costLabel={editCost}
          placeholder={t("simple.scene.editPlaceholder")}
          examples={[t("simple.mechanic.exDarker"), t("simple.mechanic.exHeadline"), t("simple.scene.exReward")]}
        />
      ) : null}

      {u && plan && auto.phase !== "review" ? <TzJobCard u={u} rows={<PlanRows plan={plan} landing={landing} />} /> : null}

      {auto.phase === "done" && u && auto.input ? (
        <NextTools
          from={landing ? "scene" : "playable"}
          understood={u}
          input={auto.input}
          image={nextImage || undefined}
          only={landing ? ["banner", "email", "campaign"] : ["banner", "email", "landing", "campaign"]}
        />
      ) : null}
    </div>
  );
}
