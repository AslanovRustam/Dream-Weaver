"use client";

// Простой режим GIF-генератора: ТЗ в любом виде → «Создать». Движок ТЗ решает,
// анимировать ли приложенный готовый баннер или сделать новый, под какую сеть,
// какие размеры и какое движение. Здесь — один поток сверху вниз: ввод → ход
// работы → план (если нужен) или «Как я понял ТЗ» → итог проверки → правка и
// «что дальше». Оркестровка — в GifGenApp.
import { tzFacts } from "@/lib/offerTruth";
import { ImagePlay } from "lucide-react";

import { AutoSteps } from "@/components/simple/AutoSteps";
import { CheckOutcome } from "@/components/simple/CheckOutcome";
import { NextTools } from "@/components/simple/NextTools";
import { ComplianceCheck } from "@/components/compliance/ComplianceCheck";
import { TzEditBox } from "@/components/simple/TzEditBox";
import { TzInputBox, tzExample, type TzExample } from "@/components/simple/TzInputBox";
import { translate, useT } from "@/lib/i18n";
import { JobRow, TzJobCard } from "@/components/simple/TzJobCard";
import { TzPlanGate } from "@/components/simple/TzPlanGate";
import { WeightField } from "@/components/gif/WeightField";
import { kbLabel, parseKb, type GifWeight } from "@/lib/gifWeight";
import { cappedKb, GIF_NETWORK_BY_ID, withLimit, type GifMode, type GifNetwork, type GifNetworkId } from "@/lib/gifNetworks";
import type { GeneratePayload } from "@/lib/imageGen";
import type { TzCheck, TzRequirement, TzRunInput, TzUnderstood } from "@/lib/tz/client";
import type { GifTzPlan } from "@/lib/tz/plans/gif";

export type GifAutoPhase =
  | "reading"
  | "review"
  | "planning"
  | "generating"
  | "checking"
  | "fixing"
  | "verdict"
  | "gif"
  | "done"
  | "error";

/** Фазы, в которых автопилот работает сам (остальные ждут человека или закончены). */
export const GIF_WORKING = new Set<GifAutoPhase>(["reading", "planning", "generating", "checking", "fixing", "gif"]);

export type GifSource =
  | { kind: "card"; id: string; name: string; image: string }
  | { kind: "upload"; name: string; image: string };

/** Сборка GIF: баннер, сеть, размеры, движение, повторы. */
export type GifRun = { image: string; net: GifNetworkId; sizes: string[]; mode?: GifMode; plays: number; weight?: GifWeight; fieldKb?: number | null };

/** Всё состояние автопилота — оно же снимок для восстановления после перезагрузки. */
export type GifAutoState = {
  phase: GifAutoPhase;
  error?: string;
  /** На каком шаге упало — там и показываем ошибку. */
  failedAt?: GifAutoPhase;
  /** Прервано перезагрузкой страницы (восстановлено из снимка). */
  interrupted?: boolean;
  log?: string[];
  input?: TzRunInput;
  /** Лимит веса из поля, КБ — главнее ТЗ. */
  fieldKb?: number | null;
  /** Баннер, переданный другим инструментом. */
  handoffImage?: string;
  u?: TzUnderstood;
  plan?: GifTzPlan;
  /** Откуда баннер: приложен в ТЗ / сделан по шаблону. */
  from?: "attached" | "generated";
  /** Готовый баннер из ТЗ (data URL / ссылка). */
  attached?: string;
  cost?: number;
  costNote?: string;
  templateName?: string;
  /** Форма мастер-баннера — основа для исправлений и правок. */
  payload?: GeneratePayload;
  source?: GifSource;
  /** Баннер-исходник, когда он уже есть. */
  image?: string;
  check?: TzCheck | null;
  /** Требования, по которым проверялся баннер. */
  reqs?: TzRequirement[];
  retried?: boolean;
  accepted?: boolean;
  /** Размеры, которые собираем, и что сеть не принимает. */
  sizes?: string[];
  skipped?: string[];
  run?: GifRun;
  /** Итог сборки: сколько GIF прошли требования сети. */
  built?: { done: number; ok: number; failed: number };
};

const MOTION_LABEL = (m: GifTzPlan["motion"]) => translate(`simple.gif.motion.${m}`);

/** Примеры GIF-задач под полем ТЗ. */
export const GIF_TZ_EXAMPLES: TzExample[] = ["google", "animate", "frames", "slot"].map((id) => tzExample(`simple.examples.gif.${id}`));

/** Под какой вес собираю и откуда это известно. */
function weightLine(net: GifNetwork, auto: GifAutoState): string {
  const field = auto.fieldKb ?? null;
  const w = auto.plan?.weight;
  const real = (kb: number) => kbLabel(Math.round(withLimit(net, kb).maxBytes / 1024));
  const cap = (kb: number, where: string) =>
    cappedKb(net, kb)
      ? translate("simple.gif.weight.capped", { real: real(kb), where, kb: kbLabel(kb), net: net.label })
      : translate("simple.gif.weight.upTo", { real: real(kb), where });
  if (field) return cap(field, translate("simple.gif.weight.fromField"));
  const own = Object.entries(w?.bySize ?? {}).filter(([k]) => !auto.sizes || auto.sizes.includes(k));
  const base = w?.maxKb
    ? cap(w.maxKb, translate("simple.common.fromTz"))
    : net.maxBytes === Infinity
      ? translate("simple.gif.weight.noLimit")
      : translate("simple.gif.weight.upTo", {
          real: kbLabel(net.maxBytes / 1024),
          where: net.id === "google" ? translate("simple.gif.weight.netRule") : translate("simple.gif.weight.netGuide"),
        });
  if (!own.length) return base;
  const list = own.map(([k, kb]) => translate("simple.gif.weight.sizeUpTo", { size: k.replace("x", "×"), real: real(kb) })).join(", ");
  const rest = !auto.sizes || auto.sizes.some((k) => !w?.bySize[k]);
  return rest ? translate("simple.gif.weight.fromTzRest", { list, base }) : translate("simple.gif.weight.fromTzList", { list });
}

/** Решения GIF строками JobRow — для карточки «Как я понял ТЗ» и для плана перед запуском. */
function Decisions({ auto }: { auto: GifAutoState }) {
  const t = useT();
  const { u, plan } = auto;
  if (!u || !plan) return null;
  const net = GIF_NETWORK_BY_ID.get(plan.network);
  return (
    <>
      <JobRow label={t("simple.common.row.banner")}>
        {auto.from === "attached"
          ? t("simple.gif.bannerAttached")
          : `${auto.templateName ? t("simple.gif.bannerNewTpl", { tpl: auto.templateName }) : t("simple.gif.bannerNew")}${u.job.banners[0]?.presetWhy ? ` — ${u.job.banners[0].presetWhy}` : ""}`}
      </JobRow>
      <JobRow label={t("simple.gif.row.network")}>
        {net?.label ?? plan.network}
        {plan.networkWhy ? ` — ${plan.networkWhy}` : ""}
      </JobRow>
      {net ? <JobRow label={t("simple.gif.row.weight")}>{weightLine(net, auto)}</JobRow> : null}
      {auto.sizes?.length ? (
        <JobRow label={t("simple.common.row.sizes")}>
          {auto.sizes.map((k) => k.replace("x", "×")).join(", ")}
          {auto.skipped?.length ? (
            <span className="text-muted-foreground">
              {" "}
              · {t("simple.gif.notAccepted", { net: net?.label ?? "" })}: {auto.skipped.map((k) => k.replace("x", "×")).join(", ")}
            </span>
          ) : null}
        </JobRow>
      ) : null}
      <JobRow label={t("simple.gif.row.motion")}>
        {MOTION_LABEL(plan.motion)}
        {plan.motionWhy ? ` — ${plan.motionWhy}` : ""}
      </JobRow>
      <JobRow label={t("simple.gif.row.loops")}>
        {plan.loops
          ? `${t("simple.gif.loopsN", { n: plan.loops })}${net?.maxSeconds ? ` ${t("simple.gif.loopsMax", { s: net.maxSeconds })}` : ""}`
          : net?.maxSeconds
            ? t("simple.gif.loopsFit", { s: net.maxSeconds })
            : t("simple.gif.loopsInfinite")}
      </JobRow>
      {auto.built ? (
        <JobRow label={t("simple.gif.row.result")}>
          {t("simple.gif.builtDone", { n: auto.built.done })}
          {auto.built.ok < auto.built.done ? t("simple.gif.builtOk", { n: auto.built.ok }) : t("simple.gif.builtAllOk")}
          {auto.built.failed ? t("simple.gif.builtFailed", { n: auto.built.failed }) : ""}
        </JobRow>
      ) : null}
    </>
  );
}

export function SimpleGifPanel({
  auto,
  busy,
  hasResults,
  estimate,
  retryCost,
  tweakCost,
  onRun,
  onGate,
  onBackToInput,
  onRetry,
  weightText,
  onWeight,
  onRebuild,
  onAccept,
  onRetryCheck,
  onTweak,
}: {
  auto: GifAutoState | null;
  /** Автопилот или сборка сейчас работают. */
  busy: boolean;
  /** GIF уже на экране (после перезагрузки их нет — только снимок). */
  hasResults: boolean;
  estimate: string;
  /** Ещё одна попытка баннера после проверки, кр. */
  retryCost: number;
  /** Подпись цены правки. */
  tweakCost: string;
  onRun: (input: TzRunInput) => void;
  onGate: (clarifications: string) => void;
  onBackToInput: () => void;
  onRetry: () => void;
  /** Лимит веса из поля, как набран. */
  weightText: string;
  onWeight: (v: string) => void;
  onRebuild: () => void;
  onAccept: () => void;
  onRetryCheck: () => void;
  onTweak: (text: string) => void;
}) {
  const t = useT();
  const u = auto?.u;
  const net = auto?.plan ? GIF_NETWORK_BY_ID.get(auto.plan.network) : undefined;
  const fieldKb = parseKb(weightText);
  const phase = auto?.phase;
  const steps = [
    { id: "reading", label: t("simple.common.reading") },
    ...(auto?.from === "attached"
      ? [{ id: "checking", label: t("simple.gif.step.attached") }]
      : [
          { id: "planning", label: t("simple.common.planningBanner") },
          { id: "generating", label: t("simple.common.generatingBanner") },
          { id: "checking", label: phase === "fixing" ? t("simple.common.fixing") : t("simple.common.checkingBanner") },
          ...(phase === "verdict" || auto?.accepted ? [{ id: "verdict", label: t("simple.gif.step.verdict") }] : []),
        ]),
    { id: "gif", label: t("simple.gif.step.gif") },
  ];
  const current =
    !auto || phase === "done"
      ? null
      : phase === "error"
        ? auto.failedAt === "fixing"
          ? "checking"
          : (auto.failedAt ?? "reading")
        : phase === "fixing"
          ? "checking"
          : (phase ?? null);
  const generated = auto?.from === "generated";

  return (
    <div className="flex flex-col gap-5">
      <TzInputBox
        tool="gif"
        examples={GIF_TZ_EXAMPLES}
        busy={busy}
        estimate={estimate}
        placeholder={t("simple.gif.placeholder")}
        options={[{ id: "useAttached", label: t("simple.gif.optAttached"), default: true }]}
        extra={
          // В плане и в готовом результате поле — там же, рядом с решением.
          phase === "review" || phase === "done" ? null : (
            <WeightField value={weightText} onChange={onWeight} placeholder={t("simple.common.fromTz")} disabled={busy} />
          )
        }
        onRun={onRun}
      />

      {auto && phase !== "review" ? (
        <AutoSteps
          steps={steps}
          current={current}
          done={phase === "done"}
          error={phase === "error" ? auto.error : undefined}
          log={auto.log}
          onRetry={onRetry}
          retryLabel={auto.interrupted ? t("simple.common.continueSame") : t("simple.common.runAgain")}
        />
      ) : null}

      {auto && u && phase === "review" ? (
        <TzPlanGate u={u} cost={auto.cost ?? null} costNote={auto.costNote} busy={busy} onRun={onGate} onEdit={onBackToInput}>
          <p>{u.job.summary}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <Decisions auto={auto} />
          </dl>
          <WeightField value={weightText} onChange={onWeight} placeholder={t("simple.common.fromTz")} net={net} disabled={busy} />
        </TzPlanGate>
      ) : auto && u ? (
        <TzJobCard u={u} check={auto.check} rows={<Decisions auto={auto} />}>
          {auto.image ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={auto.image} alt="" className="h-16 w-16 rounded-lg object-cover" />
              <span className="text-xs text-muted-foreground">
                {auto.from === "attached"
                  ? t("simple.gif.savedAttached")
                  : t("simple.gif.savedNew")}
                {auto.retried ? ` ${t("simple.gif.retried")}` : ""}
                {auto.from === "attached" && auto.check?.results.some((r) => !r.ok)
                  ? ` ${t("simple.gif.noRedraw")}`
                  : ""}
              </span>
            </div>
          ) : null}
        </TzJobCard>
      ) : null}

      {auto && generated && auto.check && auto.reqs && (phase === "verdict" || auto.accepted) ? (
        <CheckOutcome
          check={auto.check}
          requirements={auto.reqs}
          retryCost={retryCost}
          busy={busy}
          accepted={auto.accepted}
          onRetry={onRetryCheck}
          onAccept={onAccept}
        />
      ) : null}

      {auto && u && phase === "done" ? (
        <div className="flex flex-col gap-4 rounded-xl border border-border p-3">
          <div className="flex flex-col gap-2">
            <WeightField value={weightText} onChange={onWeight} placeholder={t("simple.common.fromTz")} net={net} disabled={busy} />
            {hasResults && fieldKb !== (auto.run?.fieldKb ?? null) ? (
              <button
                type="button"
                disabled={busy || !auto.source}
                onClick={onRebuild}
                className="flex items-center justify-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-sm transition hover:bg-accent-green/10 disabled:opacity-50"
              >
                <ImagePlay className="h-4 w-4" />
                {fieldKb ? t("simple.gif.rebuildKb", { kb: kbLabel(fieldKb) }) : t("simple.gif.rebuildTz")}
              </button>
            ) : null}
          </div>
          {!hasResults && auto.source ? (
            <button
              type="button"
              disabled={busy}
              onClick={onRebuild}
              className="flex items-center justify-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-sm transition hover:bg-accent-green/10 disabled:opacity-50"
            >
              <ImagePlay className="h-4 w-4" /> {t("simple.gif.showAgain")}
            </button>
          ) : null}
          <div>
            <div className="mb-1.5 text-xs text-muted-foreground">
              {generated ? t("simple.gif.editBannerHint") : t("simple.gif.editGifHint")}
            </div>
            <TzEditBox
              onEdit={onTweak}
              busy={busy}
              costLabel={tweakCost}
              placeholder={
                generated
                  ? t("simple.gif.editBannerPlaceholder")
                  : t("simple.gif.editGifPlaceholder")
              }
              examples={generated ? [t("simple.tzEdit.ex1"), t("simple.tzEdit.ex2"), t("simple.tzEdit.ex3")] : [t("simple.gif.ex1"), t("simple.gif.ex2"), t("simple.gif.ex3")]}
            />
          </div>
          {auto.source?.image ? <ComplianceCheck image={auto.source.image} geoHint={u.job.geo} facts={tzFacts(u.job)} /> : null}
          {auto.input ? <NextTools from="gif" understood={u} input={auto.input} image={auto.source?.image} /> : null}
        </div>
      ) : null}
    </div>
  );
}
