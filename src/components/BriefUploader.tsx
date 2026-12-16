"use client";

import { useRef, useState } from "react";
import { ChevronDown, FileText, Loader2, Sparkles, Upload, Wand2, X } from "lucide-react";

import { BRIEF_SCHEMAS, type BriefResult } from "@/lib/briefSchemas";
import type { SectionId } from "@/lib/sections";
import { apiFetch } from "@/lib/api-client";
import { useT } from "@/lib/i18n";

// Reusable "upload a brief (ТЗ)" panel. Accepts a pasted text or a .txt/.docx/.pdf
// file, sends it to /api/parse-brief, and offers two outcomes: fill the form
// fields, or generate the product from the brief.
export function BriefUploader({
  product,
  onApply,
  onGenerate,
  template,
}: {
  product: SectionId;
  onApply: (fields: Record<string, string>) => void;
  onGenerate: (result: BriefResult) => void;
  /** Баннер: выбранный шаблон — ТЗ не просто раскладывается по полям, а сплавляется с ним в усиленный бриф. */
  template?: { name: string; description: string; prompt: string };
}) {
  const t = useT();
  const schema = BRIEF_SCHEMAS[product];
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BriefResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applied, setApplied] = useState(false);
  // Collapsed by default — same pattern as the generator's "Расширенные
  // настройки": the header row is the toggle, and nothing below it renders
  // until the user actually wants to feed in a brief.
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleField = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const pickSelected = () =>
    Object.fromEntries(
      Object.entries(result?.fields ?? {}).filter(([k]) => selected.has(k)),
    ) as Record<string, string>;

  const reset = () => {
    setResult(null);
    setSelected(new Set());
    setError("");
    setApplied(false);
  };

  const fileToBase64 = (f: File) =>
    new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(f);
    });

  const parse = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    setApplied(false);
    try {
      const base: Record<string, unknown> = { product, ...(template ? { template } : {}) };
      let payload: Record<string, unknown> = base;
      if (mode === "file") {
        if (!file) {
          setError(t("pages.brief.pickFile"));
          setLoading(false);
          return;
        }
        payload = { ...base, fileBase64: await fileToBase64(file), fileName: file.name };
      } else {
        if (!text.trim()) {
          setError(t("pages.brief.pasteText"));
          setLoading(false);
          return;
        }
        payload = { ...base, text };
      }
      const res = await apiFetch("/api/parse-brief", { method: "POST", json: payload });
      const data = await res.json();
      if (!res.ok) {
        setError(
          [data?.error || t("pages.brief.parseFail"), data?.detail]
            .filter(Boolean)
            .join(" — "),
        );
        return;
      }
      const parsed = data as BriefResult;
      setResult(parsed);
      setSelected(new Set(Object.keys(parsed.fields || {})));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pages.brief.requestError"));
    } finally {
      setLoading(false);
    }
  };

  const fieldCount = result ? Object.keys(result.fields).length : 0;
  const labelFor = (key: string) => schema.fields.find((f) => f.key === key)?.label ?? key;

  return (
    <div className="rounded-xl border border-accent-green/25 bg-accent-green/[0.05] p-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-green/15 text-accent-green">
          <FileText className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t("pages.brief.title")}</p>
          <p className="ds-caption">
            {template ? t("pages.brief.subtitleTemplate") : t("pages.brief.subtitle")}
          </p>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <>
      <div className="mt-3">
        <div className="mb-2 flex rounded-lg border border-border p-0.5 text-xs">
          {([["file", t("pages.brief.modeFile")], ["text", t("pages.brief.modeText")]] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                reset();
              }}
              className={`min-h-8 flex-1 rounded-md px-3 font-medium transition ${
                mode === m ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "file" ? (
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.docx,.pdf"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                reset();
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border bg-elevated px-3 py-2.5 text-left text-sm transition hover:border-accent-green/50"
            >
              <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">
                {file ? file.name : t("pages.brief.pickDoc")}
              </span>
              {file ? (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                    reset();
                  }}
                  aria-label={t("pages.brief.removeFile")}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </span>
              ) : null}
            </button>
          </div>
        ) : (
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              reset();
            }}
            rows={4}
            placeholder={t("pages.brief.textPlaceholder")}
            className="min-h-[92px] w-full resize-y rounded-lg border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-accent-green"
          />
        )}

        <button
          type="button"
          onClick={parse}
          disabled={loading}
          className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {loading ? t("pages.brief.parsing") : t("pages.brief.parse")}
        </button>

        {error ? <p className="mt-2 text-xs text-[color:var(--status-error)]">{error}</p> : null}
      </div>

      {result ? (
        <div className="mt-3 rounded-lg border border-border bg-background/40 p-3">
          {result.enhanced ? (
            <div className="mb-3 rounded-lg border border-accent-green/30 bg-accent-green/[0.06] p-2.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-green">
                <Wand2 className="h-3.5 w-3.5" /> {t("pages.brief.enhanced")}{result.enhanced.template ? ` «${result.enhanced.template}»` : ""}
              </p>
              {result.enhanced.ideas.length ? (
                <ul className="mt-1.5 list-disc pl-4 text-xs text-muted-foreground">
                  {result.enhanced.ideas.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <p className="ds-caption">
              {t("pages.brief.extracted")}{" "}
              <span className="font-semibold text-foreground">{selected.size}</span>
              {fieldCount > 0 ? <span className="text-hint"> / {fieldCount}</span> : null}
            </p>
            {fieldCount > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setSelected((prev) =>
                    prev.size === fieldCount ? new Set() : new Set(Object.keys(result.fields)),
                  )
                }
                className="text-xs font-medium text-accent-green transition hover:text-[var(--accent-hover)]"
              >
                {selected.size === fieldCount ? t("pages.brief.unselectAll") : t("pages.brief.selectAll")}
              </button>
            ) : null}
          </div>
          {fieldCount > 0 ? (
            <ul className="mt-2 flex flex-col gap-1">
              {Object.entries(result.fields).map(([k, v]) => {
                const on = selected.has(k);
                return (
                  <li key={k}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 transition hover:bg-white/5">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleField(k)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--brand-lime)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-foreground">{labelFor(k)}</span>
                        <span className={`block text-xs text-muted-foreground ${k === "prompt" && result.enhanced ? "whitespace-pre-wrap" : "truncate"}`} title={v}>
                          {v}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              {t("pages.brief.noFields")}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                onApply(pickSelected());
                setApplied(true);
              }}
              disabled={selected.size === 0}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition hover:border-accent-green/50 hover:bg-white/5 disabled:opacity-50"
            >
              <Wand2 className="h-4 w-4 text-accent-green" />
              {applied ? t("pages.brief.applied") : t("pages.brief.apply")}
            </button>
            <button
              type="button"
              onClick={() => onGenerate({ ...result, fields: pickSelected() })}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-accent-green px-4 text-sm font-semibold text-on-accent transition hover:bg-[var(--accent-hover)]"
            >
              <Sparkles className="h-4 w-4" />
              {t("pages.brief.generate")}
            </button>
          </div>
        </div>
      ) : null}
        </>
      ) : null}
    </div>
  );
}
