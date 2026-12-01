"use client";

// Лимит веса GIF перед сборкой: число в КБ (понимает и «0,5 МБ»). Пусто — из ТЗ или по сети.
import { cappedKb, type GifNetwork } from "@/lib/gifNetworks";
import { GIF_KB_MAX, GIF_KB_MIN, kbLabel, parseKb } from "@/lib/gifWeight";

const QUICK = [100, 150, 200, 500];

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
  const kb = parseKb(value);
  const bad = value.trim() !== "" && kb === null;
  const cap = net ? cappedKb(net, kb) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <label className="flex items-center gap-2">
          Вес GIF до, КБ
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
          Число от {GIF_KB_MIN} КБ до {GIF_KB_MAX / 1024} МБ, например 200 или 0,5 МБ. Пока лимит не учитываю.
        </p>
      ) : cap && kb ? (
        <p className="text-xs text-muted-foreground">
          {net!.label} принимает до {kbLabel(cap)} — соберу под {kbLabel(cap)}.
        </p>
      ) : null}
    </div>
  );
}
