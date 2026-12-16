"use client";

// Простой режим баннер-генератора (и «Слоёв»): ТЗ в любом виде → «Создать».
// Остальное решает движок ТЗ (src/lib/tz). Две части:
//  - SimpleBannerInput — слева: ТЗ, примеры, «продолжить по последнему ТЗ», галочки;
//  - SimpleBannerStatus — справа над результатом: ход работы с живым журналом,
//    план и вопросы перед дорогим запуском, «Как я понял ТЗ», креативы из ТЗ,
//    итог проверки, правки словами, «дальше по этому ТЗ».
// Оркестровка — в ImageGenApp.
import { tzFacts } from "@/lib/offerTruth";
import { AlertTriangle, Check, Loader2 } from "lucide-react";

import { AutoSteps } from "@/components/simple/AutoSteps";
import { CheckOutcome } from "@/components/simple/CheckOutcome";
import { ComplianceCheck } from "@/components/compliance/ComplianceCheck";
import { NextTools } from "@/components/simple/NextTools";
import { TzEditBox } from "@/components/simple/TzEditBox";
import { TzInputBox, tzExample, type TzExample } from "@/components/simple/TzInputBox";
import { useT } from "@/lib/i18n";
import { JobRow, TzJobCard } from "@/components/simple/TzJobCard";
import { TzPlanGate } from "@/components/simple/TzPlanGate";
import type { TzCheck, TzImage, TzLinkInfo, TzRunInput, TzSource } from "@/lib/tz/client";
import type { TzJob } from "@/lib/tz/understand";

export type AutoPhase =
  | "reading"
  | "review"
  | "planning"
  | "generating"
  | "checking"
  | "fixing"
  | "decide"
  | "resizing"
  | "done"
  | "error";

export type AutoState = {
  phase: AutoPhase;
  error?: string;
  /** Прервано перезагрузкой — можно продолжить с сохранённого задания. */
  interrupted?: boolean;
  input?: TzRunInput;
  job?: TzJob;
  images?: TzImage[];
  links?: TzLinkInfo[];
  sources?: TzSource[];
  /** Живой журнал текущего шага. */
  log: string[];
  /** Какой баннер из задания делаем сейчас. */
  bannerIndex: number;
  /** Сделать все креативы из ТЗ по очереди. */
  queueAll: boolean;
  /** Готовые мастера по креативам. */
  results: { index: number; image: string }[];
  templateName?: string;
  ideas?: string[];
  check?: TzCheck;
  retried?: boolean;
  accepted?: boolean;
  /** Описание баннера от арт-директора — основа для исправлений и правок. */
  prompt?: string;
  /** Цена запуска по плану (кредиты) и из чего она. */
  cost?: number;
  costNote?: string;
  wantResizes: boolean;
  /** Два варианта на разных шаблонах, лучший — по проверке ТЗ. */
  twoVariants: boolean;
  /** Какой вариант генерируется сейчас. */
  variant?: "A" | "B";
  /** Готовые варианты текущего баннера и какой выбран. */
  candidates?: AutoCandidate[];
  chosen?: "A" | "B";
};

export type AutoCandidate = {
  key: "A" | "B";
  image: string;
  cardId: string | null;
  payload: import("@/lib/imageGen").GeneratePayload | null;
  prompt: string;
  template: string;
  check: TzCheck | null;
  score: number;
};

const BANNER_EXAMPLES: TzExample[] = ["deposit", "ucl", "halloween", "slot"].map((id) => tzExample(`simple.examples.banner.${id}`));

export function SimpleBannerInput({
  tool,
  busy,
  estimate,
  onRun,
  userTemplate,
  onResetTemplate,
}: {
  tool: string;
  busy: boolean;
  estimate: string;
  onRun: (input: TzRunInput) => void;
  /** Шаблон, выбранный человеком: ТЗ его не меняет. */
  userTemplate?: string | null;
  onResetTemplate?: () => void;
}) {
  const t = useT();
  return (
    <>
    {userTemplate ? (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
        <span>{t("simple.banner.userTpl", { name: userTemplate })}</span>
        {onResetTemplate ? (
          <button type="button" className="text-primary underline-offset-2 hover:underline" disabled={busy} onClick={onResetTemplate}>
            {t("simple.banner.userTplReset")}
          </button>
        ) : null}
      </div>
    ) : null}
    <TzInputBox
      tool={tool}
      examples={BANNER_EXAMPLES}
      busy={busy}
      estimate={estimate}
      options={[
        { id: "resizes", label: t("simple.banner.optResizes"), default: true },
        { id: "all", label: t("simple.banner.optAll"), default: true },
        { id: "two", label: t("simple.banner.optTwo"), default: false },
      ]}
      onRun={onRun}
    />
    </>
  );
}

export function SimpleBannerStatus({
  auto,
  busy,
  from,
  image,
  editCost,
  resizeReport = [],
  onGateRun,
  onGateEdit,
  onResume,
  onOutcomeRetry,
  onOutcomeAccept,
  onEdit,
  onMakeBanner,
  onShowResult,
}: {
  auto: AutoState;
  busy: boolean;
  from: "banner" | "bannerLayers";
  /** Текущий мастер — для «дальше по этому ТЗ». */
  image: string | null;
  editCost: number;
  /** Проверка ресайзов по ТЗ: размер, замечания (пусто — по ТЗ), идёт ли проверка. */
  resizeReport?: { size: string; issues: string[]; checking: boolean }[];
  onGateRun: (clarifications: string) => void;
  onGateEdit: () => void;
  onResume: () => void;
  onOutcomeRetry: () => void;
  onOutcomeAccept: () => void;
  onEdit: (text: string) => void;
  onMakeBanner: (index: number) => void;
  onShowResult: (image: string) => void;
}) {
  const t = useT();
  const job = auto.job;
  const u = job ? { job, images: auto.images ?? [], links: auto.links ?? [], sources: auto.sources ?? [] } : null;
  const many = (job?.banners.length ?? 0) > 1;
  const steps = [
    { id: "reading", label: t("simple.common.reading") },
    { id: "planning", label: t("simple.common.planningBanner") },
    {
      id: "generating",
      label: `${many ? t("simple.banner.generatingN", { i: auto.bannerIndex + 1, n: job!.banners.length }) : t("simple.common.generatingBanner")}${auto.twoVariants && auto.variant ? ` · ${t("simple.banner.variant", { v: t(`simple.banner.letter${auto.variant}`) })}` : ""}`,
    },
    { id: "checking", label: auto.phase === "fixing" ? t("simple.common.fixing") : t("simple.common.checkingBanner") },
    ...(auto.wantResizes ? [{ id: "resizing", label: t("simple.banner.resizing") }] : []),
  ];
  const current =
    auto.phase === "done"
      ? null
      : auto.phase === "fixing" || auto.phase === "decide"
        ? "checking"
        : auto.phase === "review"
          ? "planning"
          : auto.phase === "error"
            ? auto.job
              ? "generating"
              : "reading"
            : auto.phase;
  const banner = job?.banners[auto.bannerIndex];
  const reqs = job ? job.requirements.filter((r) => r.kind !== "format" && (!banner?.requirementIds.length || banner.requirementIds.includes(r.id))) : [];

  return (
    <div className="flex flex-col gap-4">
      {auto.phase !== "review" ? (
        <AutoSteps
          steps={steps}
          current={current}
          done={auto.phase === "done"}
          error={auto.phase === "error" ? auto.error : undefined}
          log={auto.log}
          onRetry={auto.interrupted || auto.job ? onResume : undefined}
          retryLabel={auto.interrupted ? t("simple.common.continueSame") : t("simple.common.runAgain")}
        />
      ) : null}

      {auto.phase === "review" && u ? (
        <TzPlanGate u={u} cost={auto.cost ?? null} costNote={auto.costNote} busy={busy} onRun={onGateRun} onEdit={onGateEdit}>
          {job!.banners.map((b, i) => (
            <div key={i}>
              <span className="font-medium">
                {job!.banners.length > 1 ? `${i + 1}. ` : ""}
                {b.name} · {b.aspect}
              </span>
              <span className="text-muted-foreground">
                {" — "}«{b.headline}»{b.cta ? ` / «${b.cta}»` : ""}
              </span>
            </div>
          ))}
          {auto.wantResizes && job!.sizes.length ? (
            <div className="text-muted-foreground">{t("simple.banner.resizes")}: {job!.sizes.map((s) => `${s.w}×${s.h}`).join(", ")}</div>
          ) : null}
        </TzPlanGate>
      ) : null}

      {auto.phase === "decide" && auto.check && job ? (
        <CheckOutcome
          check={auto.check}
          requirements={reqs}
          retryCost={editCost}
          busy={busy}
          accepted={auto.accepted}
          onRetry={onOutcomeRetry}
          onAccept={onOutcomeAccept}
        />
      ) : null}

      {resizeReport.length ? <ResizeReport rows={resizeReport} /> : null}

      {auto.phase === "done" && job && auto.input ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-3">
          <div className="text-xs text-muted-foreground">{t("simple.banner.editHint")}</div>
          <TzEditBox onEdit={onEdit} busy={busy} costLabel={t("simple.banner.editCost", { n: editCost })} />
          {image ? <ComplianceCheck image={image} geoHint={u?.job.geo} facts={u ? tzFacts(u.job) : undefined} /> : null}
          {u ? <NextTools from={from === "bannerLayers" ? "bannerLayers" : "banner"} understood={u} input={auto.input} image={image ?? undefined} /> : null}
        </div>
      ) : null}

      {u ? (
        <TzJobCard
          u={u}
          check={auto.check}
          rows={
            <>
              {auto.templateName ? (
                <JobRow label={t("simple.common.row.template")}>
                  {auto.templateName}
                  {banner?.presetWhy ? ` — ${banner.presetWhy}` : ""}
                </JobRow>
              ) : null}
              {job!.sizes.length ? (
                <JobRow label={t("simple.common.row.sizes")}>{job!.sizes.map((s) => `${s.w}×${s.h}${s.label ? ` (${s.label})` : ""}`).join(", ")}</JobRow>
              ) : null}
            </>
          }
        >
          {auto.candidates?.length ? (
            <div>
              <div className="mb-1.5 text-xs text-muted-foreground">{t("simple.banner.candidates")}</div>
              <div className="flex flex-wrap gap-3">
                {auto.candidates.map((c) => (
                  <button key={c.key} type="button" onClick={() => onShowResult(c.image)} className="w-28 text-left" title={t("simple.common.show")}>
                    <img
                      src={c.image}
                      alt=""
                      className={`h-20 w-28 rounded-md object-cover ${auto.chosen === c.key ? "ring-2 ring-accent-green" : "opacity-80"}`}
                    />
                    <div className="mt-1 text-[11px] leading-tight">
                      {t(`simple.banner.letter${c.key}`)} · {c.template}
                      <br />
                      <span className="text-muted-foreground">
                        {c.check ? t("simple.banner.score", { ok: c.check.results.filter((r) => r.ok).length, n: c.check.results.length }) : t("simple.banner.noCheck")}
                      </span>
                      {auto.chosen === c.key ? <span className="text-accent-green"> · {t("simple.banner.chosen")}</span> : null}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {many ? (
            <div>
              <div className="mb-1.5 text-xs text-muted-foreground">{t("simple.banner.creatives", { n: job!.banners.length })}</div>
              <div className="flex flex-col gap-1.5">
                {job!.banners.map((b, i) => {
                  const res = auto.results.find((r) => r.index === i);
                  const now = i === auto.bannerIndex && auto.phase !== "done";
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        {res ? (
                          <button type="button" onClick={() => onShowResult(res.image)} title={t("simple.common.show")}>
                            <img src={res.image} alt="" className="h-8 w-8 rounded object-cover" />
                          </button>
                        ) : (
                          <span className="h-8 w-8 shrink-0 rounded bg-white/5" />
                        )}
                        <span className={`truncate ${i === auto.bannerIndex ? "font-medium" : ""}`}>
                          {i + 1}. {b.name} · {b.aspect}
                        </span>
                      </span>
                      {res ? (
                        <Check className="h-4 w-4 shrink-0 text-accent-green" />
                      ) : now && busy ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-green" />
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onMakeBanner(i)}
                          className="shrink-0 rounded-md border border-border px-2 py-0.5 hover:border-foreground/40 disabled:opacity-50"
                        >
                          {t("simple.banner.make")}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </TzJobCard>
      ) : null}
    </div>
  );
}

/** Итог проверки ресайзов: сколько по ТЗ и что не так с остальными (переделать — в меню плитки). */
function ResizeReport({ rows }: { rows: { size: string; issues: string[]; checking: boolean }[] }) {
  const t = useT();
  const bad = rows.filter((r) => !r.checking && r.issues.length);
  const checking = rows.filter((r) => r.checking).length;
  const ok = rows.length - bad.length - checking;
  return (
    <div className={`flex flex-col gap-1.5 rounded-xl border p-3 text-xs ${bad.length ? "border-amber-400/40 bg-amber-400/5" : "border-border bg-background/40"}`}>
      <div className="flex items-center gap-1.5 font-medium">
        {bad.length ? <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> : <Check className="h-3.5 w-3.5 text-accent-green" />}
        {t("simple.banner.resizeOk", { ok, n: rows.length })}
        {checking ? <span className="font-normal text-muted-foreground"> · {t("simple.banner.resizeChecking", { n: checking })}</span> : null}
      </div>
      {bad.length ? (
        <>
          <ul className="list-disc pl-5">
            {bad.map((r) => (
              <li key={r.size}>
                <span className="font-mono">{r.size}</span> — {r.issues.join("; ")}
              </li>
            ))}
          </ul>
          <div className="text-muted-foreground">{t("simple.banner.resizeHint")}</div>
        </>
      ) : null}
    </div>
  );
}
