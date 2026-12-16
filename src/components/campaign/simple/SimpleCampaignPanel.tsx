"use client";

// Простой режим кампании: ТЗ в любом виде, галочки частей → «Создать».
// Один поток сверху вниз: ввод → ход работы (с живым журналом) → план с ценой
// и решением по каждой части («Запускаем») → тексты и графика → итог: архив,
// проверка баннеров по ТЗ, правка словами, «дальше по этому ТЗ» → карточка
// «Как я понял ТЗ». Оркестровка — в CampaignApp.
import Link from "next/link";
import { AlertTriangle, Check, Download, Loader2, X } from "lucide-react";

import { PRESETS } from "@/components/PresetSidebar";
import { AutoSteps } from "@/components/simple/AutoSteps";
import { CheckOutcome } from "@/components/simple/CheckOutcome";
import { NextTools } from "@/components/simple/NextTools";
import { TzEditBox } from "@/components/simple/TzEditBox";
import { TzInputBox, type TzExample } from "@/components/simple/TzInputBox";
import { JobRow, TzJobCard } from "@/components/simple/TzJobCard";
import { TzPlanGate } from "@/components/simple/TzPlanGate";
import { EMAIL_TEMPLATES } from "@/lib/emailTemplates";
import { SCENES } from "@/lib/scenes/presets";
import type { TzCheck, TzRequirement, TzRunInput, TzUnderstood } from "@/lib/tz/client";
import type { AssetStepState } from "@/lib/useAssetRun";
import { briefHeadline, type CampaignBrief, type CampaignPart } from "@/lib/campaign";
import { useT } from "@/lib/i18n";
import { emailTemplateName, kindName, sceneName } from "@/lib/i18n/labels";
import type { CampaignDecisions, JobImages, SimpleBannerSpec } from "./fromJob";

export type CampaignAutoPhase = "reading" | "planning" | "review" | "copy" | "generating" | "checking" | "fixing" | "done" | "error";

/** Проверка одного баннера по ТЗ. */
export type BannerCheck = { check: TzCheck; fixed: boolean; accepted?: boolean; busy?: boolean };

export type CampaignAuto = {
  phase: CampaignAutoPhase;
  /** На каком шаге остановились с ошибкой (или перезагрузкой). */
  failedAt?: CampaignAutoPhase;
  error?: string;
  /** Живой журнал: строки разбора ТЗ и свои. */
  log?: string[];
  /** Исходный ввод — для повтора и «дальше по этому ТЗ». */
  input?: TzRunInput;
  u?: TzUnderstood;
  d?: CampaignDecisions;
  img?: JobImages;
  /** Сколько картинок и кредитов ушло в графику. */
  count?: number;
  credits?: number;
  /** Проверка баннеров: индекс баннера → итог. */
  checks?: Record<number, BannerCheck>;
};

const EXAMPLE_IDS = ["halloween", "plinko", "final", "winback"] as const;
/** Примеры ТЗ — на языке интерфейса. */
const examplesFor = (t: (k: string) => string): TzExample[] =>
  EXAMPLE_IDS.map((id) => ({ label: t(`campaign.simple.examples.${id}.label`), text: t(`campaign.simple.examples.${id}.text`) }));

const sceneLabel = (id: string) => sceneName(id, SCENES.find((s) => s.id === id)?.label ?? id);

/** Строки «часть — решение — почему» (план перед запуском и карточка). */
function PartRows({ d, brief, u }: { d: CampaignDecisions; brief: CampaignBrief; u: TzUnderstood }) {
  const t = useT();
  const specs = (brief.banners ?? []) as SimpleBannerSpec[];
  const what = (id: CampaignPart): string => {
    if (id === "landing")
      return brief.landing === "scene"
        ? t("campaign.plan.game", { name: sceneLabel(brief.scene) })
        : ["wheel", "slot", "crash", "match"].includes(brief.landing)
          ? t(`campaign.simple.mech.${brief.landing}`)
          : brief.landing;
    if (id === "playable") return t("campaign.plan.quoted", { name: sceneLabel(brief.scene) });
    if (id === "email") return brief.emailTemplate ? emailTemplateName(brief.emailTemplate, EMAIL_TEMPLATES.find((x) => x.id === brief.emailTemplate)?.name) : "";
    return (specs.length ? specs : [{ name: t("campaign.lucky.banner"), aspect: "16:9" }]).map((s) => `${s.name} · ${s.aspect}`).join("; ");
  };
  const tplName = PRESETS.find((p) => p.id === specs[0]?.presetId)?.name;
  const tplWhy = u.job.banners[0]?.presetWhy;
  const on = (id: CampaignPart) => !!d.parts.find((p) => p.id === id)?.on;
  return (
    <>
      {d.parts.map((p) => (
        <JobRow key={p.id} label={t(`campaign.simple.partLabel.${p.id}`)}>
          {p.on ? (
            <>
              <b className="font-medium">{what(p.id)}</b>
              {p.why ? ` — ${p.why}` : ""}
              {p.id === "banner" && tplName ? (
                <span className="block text-muted-foreground">
                  {t("campaign.simple.template", { name: tplName })}{tplWhy ? ` — ${tplWhy}` : ""}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted-foreground">
              {p.off ? t(`campaign.simple.off.${p.off}`) : t("campaign.simple.skip")}
              {p.off === "brief" && p.why ? ` (${p.why})` : ""}
            </span>
          )}
        </JobRow>
      ))}
      {on("email") && !on("banner") ? <JobRow label={t("campaign.simple.heroRow")}>{t("campaign.simple.heroRowText")}</JobRow> : null}
    </>
  );
}

export function SimpleCampaignPanel({
  auto,
  busy,
  estimate,
  showPlayable,
  brief,
  run,
  cost,
  costNote,
  bannerImages,
  bannerCost,
  editCost,
  onRun,
  onConfirm,
  onEditTz,
  onRetry,
  onCancel,
  onDownload,
  onRetryBanner,
  onAcceptBanner,
  onEditStyle,
  reqsFor,
  zipping,
}: {
  auto: CampaignAuto | null;
  busy: boolean;
  estimate: string;
  showPlayable: boolean;
  /** Текущий бриф — что в итоге ушло в части (заголовок, кнопка, ссылка, баннеры). */
  brief: CampaignBrief;
  run: { steps: AssetStepState[]; running: boolean; notEnough: string };
  /** Цена запуска по плану (отмеченные части) и из чего она. */
  cost: number;
  costNote: string;
  /** Готовые баннеры — по порядку заданий. */
  bannerImages: (string | undefined)[];
  bannerCost: number;
  /** Цена правки стиля — перерисовка всей графики. */
  editCost: number;
  onRun: (input: TzRunInput) => void;
  onConfirm: (clarifications: string) => void;
  onEditTz: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onDownload: () => void;
  onRetryBanner: (i: number) => void;
  onAcceptBanner: (i: number) => void;
  onEditStyle: (text: string) => void;
  reqsFor: (i: number) => TzRequirement[];
  zipping: boolean;
}) {
  const t = useT();
  const d = auto?.d;
  const u = auto?.u;
  const wantBanner = !!d?.parts.find((p) => p.id === "banner")?.on;
  const steps = [
    { id: "reading", label: t("campaign.simple.steps.reading") },
    { id: "planning", label: t("campaign.simple.steps.planning") },
    { id: "copy", label: t("campaign.simple.steps.copy") },
    {
      id: "generating",
      label: auto?.credits
        ? t("campaign.simple.steps.generatingCost", { count: auto.count ?? 0, credits: auto.credits })
        : t("campaign.simple.steps.generating"),
    },
    ...(wantBanner || !d ? [{ id: "checking", label: auto?.phase === "fixing" ? t("campaign.simple.steps.fixing") : t("campaign.simple.steps.checking") }] : []),
  ];
  const review = auto?.phase === "review";
  const current =
    !auto || auto.phase === "done" ? null : auto.phase === "error" ? (auto.failedAt ?? "reading") : auto.phase === "fixing" ? "checking" : auto.phase;
  // Пока рисуем — в журнале то, что рисуется сейчас.
  const log =
    auto?.phase === "generating"
      ? [
          ...run.steps.filter((s) => s.status === "done").slice(-2).map((s) => t("campaign.simple.logDone", { label: s.label })),
          ...run.steps.filter((s) => s.status === "running").map((s) => t("campaign.simple.logDrawing", { label: s.label })),
        ]
      : (auto?.log ?? []);
  const failed = run.steps.filter((s) => s.status === "error").length;
  const doneSteps = run.steps.filter((s) => s.status === "done").length;
  const specs = (brief.banners ?? []) as SimpleBannerSpec[];
  const showRun = run.steps.length > 0 && (auto ? ["generating", "checking", "fixing", "done"].includes(auto.phase) : run.running);

  return (
    <div className="flex flex-col gap-5">
      <TzInputBox
        tool="campaign"
        examples={examplesFor(t)}
        busy={busy}
        estimate={estimate}
        options={[
          { id: "landing", label: t("campaign.simple.options.landing"), default: true },
          ...(showPlayable ? [{ id: "playable", label: t("campaign.simple.options.playable"), default: true }] : []),
          { id: "email", label: t("campaign.simple.options.email"), default: true },
          { id: "banner", label: t("campaign.simple.options.banner"), default: true },
        ]}
        onRun={onRun}
      />

      {auto ? (
        review ? (
          <AutoSteps steps={steps.slice(0, 2)} current={null} done />
        ) : (
          <AutoSteps
            steps={steps}
            current={current}
            done={auto.phase === "done"}
            error={auto.phase === "error" ? auto.error : undefined}
            log={log}
            onRetry={auto.phase === "error" ? onRetry : undefined}
            retryLabel={auto.error === t("campaign.auto.reload") || auto.error === "Прервано перезагрузкой" ? t("campaign.simple.resume") : t("campaign.simple.rerun")}
          />
        )
      ) : null}

      {review && u && d ? (
        <TzPlanGate u={u} cost={cost} costNote={costNote} busy={busy} onRun={onConfirm} onEdit={onEditTz}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <JobRow label={t("campaign.simple.theme")}>
              {d.roll.themeName}
              {d.plan.visualWhy ? ` — ${d.plan.visualWhy}` : ""}
            </JobRow>
            <PartRows d={d} brief={brief} u={u} />
          </dl>
        </TzPlanGate>
      ) : null}

      {showRun ? (
        <div className="rounded-xl border border-border bg-background/40 p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {t("campaign.simple.progress", { done: doneSteps, total: run.steps.length })}
              {failed ? t("campaign.simple.progressFailed", { n: failed }) : ""}
            </span>
            {run.running ? (
              <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 hover:text-foreground">
                <X className="h-3.5 w-3.5" /> {t("campaign.simple.cancelRest")}
              </button>
            ) : null}
          </div>
          <ul className="flex flex-col gap-1">
            {run.steps.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-xs">
                {s.status === "done" ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-accent-green" />
                ) : s.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                ) : s.status === "error" ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-border" />
                )}
                <span className={s.status === "done" ? "" : "text-muted-foreground"}>
                  {s.label}
                  {s.status === "error" && s.error ? <span className="block text-amber-400/90">{s.error}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {auto?.phase === "done" ? (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={onDownload}
            disabled={zipping}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Download className="h-4 w-4" /> {zipping ? t("campaign.zip.busy") : t("campaign.zip.download")}
          </button>
          <p className="-mt-2 text-center ds-caption">
            {t("campaign.simple.previewRight")}{" "}
            <Link href="/campaign/view" className="text-foreground/80 underline-offset-2 hover:text-foreground hover:underline">
              {t("campaign.lucky.viewPage")}
            </Link>
          </p>

          {Object.entries(auto.checks ?? {}).map(([k, c]) => {
            const i = Number(k);
            const img = bannerImages[i];
            if (!c.check.results.some((r) => !r.ok) && !c.check.faceCovered && !c.check.extra?.length) return null;
            return (
              <div key={k} className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {img ? <img src={img} alt="" className="h-10 w-auto rounded-md border border-border" /> : null}
                  {specs[i] ? `${specs[i].name} · ${specs[i].aspect}` : t("campaign.lucky.bannerN", { n: i + 1 })}
                </div>
                <CheckOutcome
                  check={c.check}
                  requirements={reqsFor(i)}
                  retryCost={bannerCost}
                  busy={c.busy || busy}
                  accepted={c.accepted}
                  onRetry={() => onRetryBanner(i)}
                  onAccept={() => onAcceptBanner(i)}
                />
              </div>
            );
          })}

          <div>
            <div className="mb-1.5 text-xs text-muted-foreground">{t("campaign.simple.editStyle")}</div>
            <TzEditBox
              busy={busy}
              onEdit={onEditStyle}
              costLabel={t("campaign.simple.editCost", { credits: editCost })}
              placeholder={t("campaign.simple.editPlaceholder")}
              examples={[t("campaign.simple.editExamples.darker"), t("campaign.simple.editExamples.gold"), t("campaign.simple.editExamples.brighter")]}
            />
          </div>

          {u && auto.input ? <NextTools from="campaign" understood={u} input={auto.input} image={bannerImages[0]} /> : null}
        </div>
      ) : null}

      {u && d ? (
        <TzJobCard
          u={u}
          rows={
            <>
              <JobRow label={t("campaign.simple.rows.kind")}>
                {kindName(d.plan.kind === "sport" ? "sport" : "casino")}
                {d.plan.kindWhy ? ` — ${d.plan.kindWhy}` : ""}
              </JobRow>
              {!review ? (
                <>
                  <JobRow label={t("campaign.simple.theme")}>
                    {d.roll.themeName}
                    {d.plan.visualWhy ? ` — ${d.plan.visualWhy}` : ""}
                  </JobRow>
                  <PartRows d={d} brief={brief} u={u} />
                </>
              ) : null}
              {d.langNote ? <JobRow label={t("campaign.simple.rows.lang")}>{d.langNote}</JobRow> : null}
              <JobRow label={t("campaign.simple.rows.headline")}>
                {briefHeadline(brief)}
                {d.plan.headlineFromBrief ? t("campaign.simple.rows.fromTz") : ""}
              </JobRow>
              <JobRow label={t("campaign.simple.rows.cta")}>{brief.cta}</JobRow>
              <JobRow label={t("campaign.simple.rows.link")}>
                {brief.link ? `${brief.link}${d.linkFrom === "site" ? t("campaign.simple.rows.linkSite") : ""}` : t("campaign.simple.rows.noLink")}
              </JobRow>
              {auto?.img ? (
                <>
                  <JobRow label={t("campaign.simple.rows.logo")}>
                    {t(auto.img.logoFrom === "brief" ? "campaign.simple.rows.logoTz" : auto.img.logoFrom === "site" ? "campaign.simple.rows.logoSite" : "campaign.simple.rows.logoNone")}
                  </JobRow>
                  <JobRow label={t("campaign.simple.rows.color")}>
                    {t(
                      auto.img.colorFrom === "brand"
                        ? "campaign.simple.rows.colorBrand"
                        : auto.img.colorFrom === "site"
                          ? "campaign.simple.rows.colorSite"
                          : auto.img.colorFrom === "ref"
                            ? "campaign.simple.rows.colorRef"
                            : auto.img.colorFrom === "style"
                              ? "campaign.simple.rows.colorStyle"
                              : "campaign.simple.rows.colorBg",
                    )}
                  </JobRow>
                  {auto.img.refFrom ? <JobRow label={t("campaign.simple.rows.ref")}>{t(auto.img.refFrom === "main" ? "campaign.simple.rows.refMain" : "campaign.simple.rows.refChar")}</JobRow> : null}
                </>
              ) : null}
            </>
          }
          check={null}
        />
      ) : null}
    </div>
  );
}
