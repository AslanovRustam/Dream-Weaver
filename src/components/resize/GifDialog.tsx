"use client";
// GIF баннера собирается композицией слоёв (src/lib/bannerLayers.ts): фон без текста и
// без персонажа, персонаж отдельным слоем (код ставит его с учётом текста), надписи и
// кнопка, нарисованные моделью в стиле мастера, — всё это анимирует код. Слоёв ещё нет —
// «Собрать из слоёв» (части кэшируются на мастер и сохраняются в карточку Истории).
// «Блик поверх» — запасной вариант по готовой картинке. Превью — сам итоговый GIF.
// Сеть (src/lib/gifNetworks.ts) решает, как собирать: сценарий, частота кадров,
// повторы и лимит веса; под превью — чек-лист техтребований сети.
import { useEffect, useMemo, useState } from "react";
import { Check, Download, Layers, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type GifEffects } from "@/lib/bannerGif";
import { type LayerSource, type SlideName } from "@/lib/bannerLayers";
import { WeightField } from "@/components/gif/WeightField";
import { parseKb } from "@/lib/gifWeight";
import { buildGif, slidesOf } from "@/lib/gifRender";
import {
  GIF_NETWORKS,
  GIF_NETWORK_BY_ID,
  withLimit,
  planGif,
  type GifCheck,
  type GifMode,
  type GifNetworkId,
} from "@/lib/gifNetworks";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  /** Точный размер (ресайз). Нет — мастер: уменьшаем с его пропорциями. */
  size?: { w: number; h: number };
  /** Слои уже есть (тонкий формат из пакета) — анимируем сразу. */
  layers?: LayerSource;
  /** Собрать слои под размер GIF (подложка формы + надписи мастера; стоит генерации). */
  /** Сеть, под которую уже собирали; нет — последняя выбранная. */
  startNet?: GifNetworkId;
  /** Лимит веса из ТЗ или поля, КБ. */
  maxKb?: number | null;
  buildLayers?: (size: { w: number; h: number }) => Promise<LayerSource>;
};

/** Размеры GIF из мастера: дисплейные Google + 1200×628 (нативные и прямые размещения). */
const GIF_SIZES = [
  "300x250",
  "336x280",
  "300x600",
  "160x600",
  "580x400",
  "728x90",
  "970x250",
  "320x50",
  "320x100",
  "1200x628",
];
const SLIDE_LABEL: Record<SlideName, string> = {
  headline: "заголовок",
  offer: "оффер",
  note: "условия",
  sub: "доп-текст",
  brand: "лого",
};
const NET_KEY = "gengo.gif.network";
/** 1 показ, 3 показа, 7 показов. */
const showsWord = (n: number) =>
  n % 10 === 1 && n % 100 !== 11
    ? "показ"
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
      ? "показа"
      : "показов";

/** Последняя выбранная сеть — удобство на этом устройстве; без хранилища — Google. */
function savedNetwork(): GifNetworkId {
  try {
    const v = localStorage.getItem(NET_KEY);
    if (v && GIF_NETWORK_BY_ID.has(v as GifNetworkId)) return v as GifNetworkId;
  } catch {
    /* приватный режим */
  }
  return "google";
}

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition ${on ? "border-accent-green bg-accent-green/15 text-foreground" : "border-border text-muted-foreground hover:bg-white/5"}`;

export function GifDialog({ open, onOpenChange, src, size, layers: given, buildLayers, maxKb, startNet }: Props) {
  // Размер: у ресайза — его; у мастера — из ходовых дисплейных.
  const [pick, setPick] = useState("300x250");
  const dims = useMemo(() => {
    if (size) return { w: size.w, h: size.h };
    const [w, h] = pick.split("x").map(Number);
    return { w, h };
    // size приходит новым объектом на каждый рендер родителя — сравниваем числа,
    // иначе GIF пересобирается на любой рендер пакета.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size?.w, size?.h, pick]);
  // Слои под этот размер, собранные в окне (подложка формы — своя для каждого размера).
  const [built, setBuilt] = useState<{ key: string; layers: LayerSource } | null>(null);
  const [building, setBuilding] = useState(false);
  const dimsKey = `${dims.w}x${dims.h}`;
  // Собранные в окне слои (персонаж отдельно) главнее слоёв тайла (персонаж в подложке).
  const fresh = built?.key === dimsKey ? built.layers : undefined;
  const layers = fresh ?? given;
  const build = async () => {
    if (!buildLayers) return;
    setBuilding(true);
    try {
      setBuilt({ key: dimsKey, layers: await buildLayers(dims) });
    } catch (e) {
      toast.error("Не удалось собрать слои", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBuilding(false);
    }
  };
  // Кадры по очереди — если есть что чередовать (заголовок, оффер, доп-текст, лого).
  const slideNames = useMemo(() => slidesOf(layers), [layers]);
  const canSlides = slideNames.length > 1;
  const [netId, setNetId] = useState<GifNetworkId>(() => startNet ?? savedNetwork());
  const baseNet = GIF_NETWORK_BY_ID.get(netId)!;
  // Свой лимит веса: после паузы в наборе — иначе GIF пересобирается на каждую цифру.
  const [weight, setWeight] = useState(maxKb ? String(maxKb) : "");
  const [limitKb, setLimitKb] = useState<number | null>(maxKb ?? null);
  useEffect(() => {
    const t = setTimeout(() => setLimitKb(parseKb(weight)), 500);
    return () => clearTimeout(t);
  }, [weight]);
  const net = useMemo(() => withLimit(baseNet, limitKb), [baseNet, limitKb]);
  const plan = useMemo(
    () => planGif(net, { w: dims.w, h: dims.h, layered: !!layers, slides: slideNames.length }),
    [net, dims, layers, slideNames.length],
  );
  // Сценарий — по плану сети; пользователь может сменить, смена сети возвращает план.
  const [mode, setMode] = useState<GifMode>(plan.mode);
  useEffect(() => setMode(plan.mode), [plan.mode]);
  const [fx, setFx] = useState<GifEffects>({ shine: true, sparkles: true, zoom: false });
  const [wantPlays, setWantPlays] = useState(0);
  const [gif, setGif] = useState<{
    url: string;
    kb: number;
    fps: number;
    colors: number;
    checks: GifCheck[];
    plays: number;
    mode: GifMode;
    stepped: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  // Старый GIF освобождаем, когда его сменил новый (или окно закрыли), — не раньше:
  // иначе превью показывает отозванную ссылку.
  useEffect(() => () => void (gif && URL.revokeObjectURL(gif.url)), [gif]);

  const pickNet = (id: GifNetworkId) => {
    setNetId(id);
    try {
      localStorage.setItem(NET_KEY, id);
    } catch {
      /* приватный режим */
    }
  };

  useEffect(() => {
    if (!open) return;
    let off = false;
    setBusy(true);
    // Даём кадру отрисовать спиннер — кодирование идёт в основном потоке.
    const t = setTimeout(async () => {
      try {
        const r = await buildGif({ net, w: dims.w, h: dims.h, layers, src, mode, fx, wantPlays });
        if (off) return;
        const url = URL.createObjectURL(new Blob([r.bytes as BlobPart], { type: "image/gif" }));
        if (off) return URL.revokeObjectURL(url);
        setGif({
          url,
          kb: r.bytes.length / 1024,
          fps: r.fps,
          colors: r.colors,
          plays: r.plays,
          mode: r.mode,
          stepped: r.stepped,
          checks: r.checks,
        });
      } catch (e) {
        if (!off)
          toast.error("Не удалось собрать GIF", {
            description: e instanceof Error ? e.message : String(e),
          });
      } finally {
        if (!off) setBusy(false);
      }
    }, 40);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [open, src, dims, fx, wantPlays, mode, layers, net]);

  const none = mode === "flat" && !fx.shine && !fx.sparkles && !fx.zoom;
  const allOk = !!gif && gif.checks.every((c) => c.ok);
  const MODES: { id: GifMode; label: string; show: boolean }[] = [
    { id: "scene", label: "Элементы", show: !!layers },
    { id: "build", label: "Сборка", show: !!layers },
    { id: "slides", label: "Кадры", show: canSlides },
    { id: "light", label: "Лёгкая", show: !!layers },
    { id: "flat", label: "Блик поверх", show: true },
  ];
  const modeNote: Record<GifMode, string> = {
    scene: "Надписи влетают по словам, оффер «бьётся», кнопка выскакивает, по ней бежит блик.",
    build: "Заголовок и кнопка стоят, остальные надписи добавляются по одной, в конце — весь баннер.",
    slides: `По очереди: ${slideNames.map((n) => SLIDE_LABEL[n]).join(" → ")}. Фон и кнопка стоят, меняется текст.`,
    light: "Надписи стоят; кнопка выскакивает и толкается, по ней бежит блик, мерцают искры.",
    flat: "Блик и искры поверх готовой картинки.",
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] max-w-3xl overflow-y-auto border-border bg-popover p-0 text-foreground">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="ds-h4 text-left">
            GIF-баннер · {dims.w}×{dims.h}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-5 p-5 md:grid-cols-[1fr_260px]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="relative flex min-h-48 min-w-0 flex-1 items-center justify-center rounded-xl bg-black/40 p-3">
              {gif ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={gif.url}
                  alt="GIF"
                  // Явная ширина: иначе во flex-контейнере полоса 728×90 ужимается до пары десятков px.
                  className="h-auto max-h-[60svh] max-w-full shrink-0 object-contain"
                  style={{ width: dims.w, opacity: busy ? 0.5 : 1 }}
                />
              ) : null}
              {busy ? (
                <Loader2 className="absolute h-8 w-8 animate-spin text-accent-green" />
              ) : null}
            </div>
            {!fresh && buildLayers ? (
              <div className="rounded-lg border border-accent-green/40 bg-accent-green/5 px-3 py-2.5 text-sm">
                <div className="mb-1 font-semibold">
                  {given ? "Персонаж отдельно от фона" : "GIF лучше собрать из слоёв"}
                </div>
                <p className="ds-caption mb-2 text-muted-foreground">
                  Фон без текста и без персонажа, персонаж отдельным слоем — код ставит его с учётом
                  надписей, — надписи и кнопка в стиле баннера. Персонаж и надписи — по генерации
                  один раз на баннер, фон — один на ориентацию; всё сохраняется в карточку Истории и
                  потом берётся оттуда без генераций.{" "}
                  {given
                    ? "Сейчас персонаж нарисован в подложке."
                    : "Сейчас в превью — блик поверх картинки."}
                </p>
                <button
                  type="button"
                  onClick={build}
                  disabled={building}
                  className="ds-btn ds-btn-primary flex items-center gap-2 px-4 py-2"
                >
                  {building ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Layers className="h-4 w-4" />
                  )}
                  {building ? "Собираем слои…" : "Собрать из слоёв"}
                </button>
              </div>
            ) : null}
            {gif ? (
              <div
                className={`rounded-lg px-3 py-2 text-sm ${allOk ? "bg-accent-green/10" : "bg-[color:var(--status-warning,#f59e0b)]/15"}`}
              >
                <div className="mb-1 font-semibold">
                  {allOk ? `Подходит для «${net.label}»` : `Не проходит требования «${net.label}»`}
                </div>
                <ul className="space-y-0.5">
                  {gif.checks.map((c) => (
                    <li key={c.label} className="flex items-center gap-1.5">
                      {c.ok ? (
                        <Check className="h-3.5 w-3.5 text-accent-green" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-[color:var(--status-error)]" />
                      )}
                      {c.label}
                    </li>
                  ))}
                </ul>
                <div className="ds-caption mt-1 text-muted-foreground">
                  {gif.fps} кадр/с · {gif.colors} цветов ·{" "}
                  {gif.mode === "light" && mode === "scene"
                    ? "влёт надписей не влез в вес — двигаются кнопка и блик · "
                    : ""}
                  {gif.mode === "slides" && mode !== "slides"
                    ? "весь текст сразу не поместился — показан по кадрам · "
                    : ""}
                  {gif.stepped ? "плавное движение не влезло в вес — собран шагами · " : ""}
                  {gif.plays > 0 ? `${gif.plays} ${showsWord(gif.plays)}` : "бесконечно"}
                </div>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-4">
            <div>
              <div className="ds-caption mb-2 text-muted-foreground">Куда пойдёт</div>
              <div className="flex flex-wrap gap-2">
                {GIF_NETWORKS.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    title={n.hint}
                    className={chip(netId === n.id)}
                    onClick={() => pickNet(n.id)}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
              <p className="ds-caption mt-2 text-muted-foreground">
                {net.hint}. {net.rules}
              </p>
              <div className="mt-3">
                <WeightField
                  value={weight}
                  onChange={setWeight}
                  net={baseNet}
                  placeholder={baseNet.maxBytes === Infinity ? "без лимита" : String(baseNet.maxBytes / 1024)}
                />
              </div>
            </div>
            <div>
              <div className="ds-caption mb-2 text-muted-foreground">Анимация</div>
              <div className="flex flex-wrap gap-2">
                {MODES.filter((m) => m.show).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={chip(mode === m.id)}
                    onClick={() => setMode(m.id)}
                  >
                    {m.label}
                    {m.id === plan.mode ? " ★" : ""}
                  </button>
                ))}
              </div>
              <p className="ds-caption mt-2 text-muted-foreground">
                {modeNote[mode]} {mode === plan.mode ? `★ ${plan.why}` : ""}
              </p>
            </div>
            {mode === "flat" ? (
              <div>
                <div className="ds-caption mb-2 text-muted-foreground">Эффекты</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={chip(fx.shine)}
                    onClick={() => setFx({ ...fx, shine: !fx.shine })}
                  >
                    Блик
                  </button>
                  <button
                    type="button"
                    className={chip(fx.sparkles)}
                    onClick={() => setFx({ ...fx, sparkles: !fx.sparkles })}
                  >
                    Искры
                  </button>
                  <button
                    type="button"
                    className={chip(fx.zoom)}
                    onClick={() => setFx({ ...fx, zoom: !fx.zoom })}
                  >
                    Наезд
                  </button>
                </div>
                {fx.zoom ? (
                  <p className="ds-caption mt-2 text-muted-foreground">
                    Наезд меняет каждый пиксель — GIF станет в разы тяжелее.
                  </p>
                ) : null}
              </div>
            ) : null}
            {net.maxSeconds === null ? (
              <div>
                <div className="ds-caption mb-2 text-muted-foreground">Повторы</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={chip(wantPlays === 0)}
                    onClick={() => setWantPlays(0)}
                  >
                    Бесконечно
                  </button>
                  <button
                    type="button"
                    className={chip(wantPlays === 3)}
                    onClick={() => setWantPlays(3)}
                  >
                    3 раза
                  </button>
                </div>
              </div>
            ) : null}
            {!size ? (
              <div>
                <div className="ds-caption mb-2 text-muted-foreground">Размер GIF</div>
                <div className="flex flex-wrap gap-2">
                  {GIF_SIZES.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={chip(pick === k)}
                      onClick={() => setPick(k)}
                    >
                      {k.replace("x", "×")}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <a
              href={gif && !none ? gif.url : undefined}
              download={`banner-${dims.w}x${dims.h}-${netId}.gif`}
              onClick={() => gif && toast.success("GIF скачан")}
              aria-disabled={!gif || busy || none}
              className={`ds-btn ds-btn-primary flex items-center justify-center gap-2 px-5 py-2.5 ${!gif || busy || none ? "pointer-events-none opacity-50" : ""}`}
            >
              <Download className="h-4 w-4" />
              Скачать GIF
            </a>
            {none ? (
              <p className="ds-caption text-muted-foreground">Включите хотя бы один эффект.</p>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
