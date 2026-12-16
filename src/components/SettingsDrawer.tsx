import { useEffect, useState } from "react";
import { Settings, X } from "lucide-react";
import { prepareLogo } from "@/lib/imageCompress";
import { translate, useT } from "@/lib/i18n";

const KEY = "webhook_url";
const BRAND_NAME_KEY = "brand_name";
const BRAND_LOGO_KEY = "brand_logo";
const BRAND_ACCENT_KEY = "brand_accent";
const LANGUAGE_KEY = "brand_language";
// One-time cleanup flag. A stale demo brand (Betano logo + name) was baked into
// some browsers' saved settings and silently applied to EVERY banner as an image
// reference the model then reproduced. We purge it exactly once so it stops
// leaking; anything the user saves afterwards persists normally.
const BRAND_RESET_KEY = "dw_brand_reset_v1";

function purgeLegacyBrandOnce() {
  if (typeof window === "undefined") return;
  try {
    if (localStorage.getItem(BRAND_RESET_KEY)) return;
    localStorage.removeItem(BRAND_LOGO_KEY);
    // Only wipe the name if it's the stale demo brand — never a real one.
    if ((localStorage.getItem(BRAND_NAME_KEY) ?? "").trim().toLowerCase() === "betano") {
      localStorage.removeItem(BRAND_NAME_KEY);
    }
    localStorage.setItem(BRAND_RESET_KEY, "1");
  } catch {
    /* localStorage unavailable — ignore */
  }
}

const LANGUAGES: { value: string; label: string }[] = [
  { value: "auto", label: "" }, // label from t() at render
  { value: "ru", label: "Русский" },
  { value: "uk", label: "Українська" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
  { value: "fr", label: "Français" },
  { value: "pl", label: "Polski" },
];

export function SettingsDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useT();
  const [url, setUrl] = useState("");
  const [brandName, setBrandName] = useState("");
  const [brandLogo, setBrandLogo] = useState("");
  const [language, setLanguage] = useState("auto");

  useEffect(() => {
    if (typeof window === "undefined") return;
    purgeLegacyBrandOnce();
    setUrl(localStorage.getItem(KEY) ?? "");
    setBrandName(localStorage.getItem(BRAND_NAME_KEY) ?? "");
    setBrandLogo(localStorage.getItem(BRAND_LOGO_KEY) ?? "");
    setLanguage(localStorage.getItem(LANGUAGE_KEY) ?? "auto");
  }, [open]);

  const saveUrl = (v: string) => {
    setUrl(v);
    localStorage.setItem(KEY, v);
  };
  const saveBrandName = (v: string) => {
    setBrandName(v);
    localStorage.setItem(BRAND_NAME_KEY, v);
  };
  const saveLanguage = (v: string) => {
    setLanguage(v);
    localStorage.setItem(LANGUAGE_KEY, v);
  };
  const saveBrandLogo = (v: string) => {
    setBrandLogo(v);
    try {
      if (v) localStorage.setItem(BRAND_LOGO_KEY, v);
      else localStorage.removeItem(BRAND_LOGO_KEY);
    } catch {
      alert(translate("pages.settings.drawer.logoQuota"));
    }
  };
  const onLogoFile = (file: File | null) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      alert(translate("pages.settings.drawer.logoTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let src = String(reader.result);
      if (/\.svg$/i.test(file.name)) src = src.replace(/^data:[^;,]*/, "data:image/svg+xml");
      prepareLogo(src)
        .then(saveBrandLogo)
        .catch(() => alert(translate("pages.settings.drawer.logoProcessFail")));
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <button
        type="button"
        aria-label={t("pages.settings.drawer.open")}
        onClick={() => onOpenChange(true)}
        className="fixed left-4 top-4 z-30 rounded-full border border-border bg-card p-2 text-foreground shadow-sm transition hover:bg-accent"
      >
        <Settings size={18} />
      </button>

      {open && (
        <div className="fixed inset-0 z-40 bg-black/60" onClick={() => onOpenChange(false)} />
      )}
      <aside
        className={`fixed left-0 top-0 z-50 h-full w-80 max-w-[90vw] transform border-r border-border bg-card shadow-xl transition-transform duration-300 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{t("pages.settings.drawer.title")}</h2>
          <button
            type="button"
            aria-label={t("pages.settings.drawer.close")}
            onClick={() => onOpenChange(false)}
            className="rounded-md p-1 hover:bg-accent"
          >
            <X size={18} />
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-4" style={{ maxHeight: "calc(100% - 49px)" }}>
          <div>
            <label className="block text-xs font-medium text-foreground/70">
              {t("pages.settings.drawer.brandName")}
            </label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => saveBrandName(e.target.value)}
              placeholder={t("pages.settings.drawer.brandNamePh")}
              className="mt-1 w-full rounded-md border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground/70">
              {t("pages.settings.drawer.logo")}
            </label>
            <div className="mt-1 flex items-center gap-3">
              {brandLogo ? (
                <img
                  src={brandLogo}
                  alt="brand logo"
                  className="h-12 w-12 rounded-md border border-border logo-tile object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-border ds-micro text-foreground/40">
                  {t("pages.settings.drawer.noLogo")}
                </div>
              )}
              <div className="flex flex-col gap-1">
                <input
                  type="file"
                  accept="image/*,.svg"
                  onChange={(e) => onLogoFile(e.target.files?.[0] ?? null)}
                  className="text-xs"
                />
                {brandLogo && (
                  <button
                    type="button"
                    onClick={() => saveBrandLogo("")}
                    className="self-start text-xs text-foreground/60 underline hover:text-foreground"
                  >
                    {t("pages.settings.drawer.remove")}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground/70">
              {t("pages.settings.drawer.language")}
            </label>
            <select
              value={language}
              onChange={(e) => saveLanguage(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-foreground"
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.value === "auto" ? t("pages.settings.drawer.langAuto") : l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="border-t border-border pt-4">
            <label className="block text-xs font-medium text-foreground/70">Webhook URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => saveUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-md border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-foreground"
            />
            <p className="mt-2 text-xs text-foreground/60">
              {t("pages.settings.drawer.autosave")}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}

export function getWebhookUrl(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(KEY) ?? "";
}

export function getBrandSettings(): {
  brand_name: string;
  brand_logo: string;
  language: string;
  /** Accent hex from the last successful "Найти по сайту" lookup, if any. */
  brand_accent: string;
} {
  if (typeof window === "undefined") {
    return { brand_name: "", brand_logo: "", language: "auto", brand_accent: "" };
  }
  purgeLegacyBrandOnce();
  return {
    brand_name: localStorage.getItem(BRAND_NAME_KEY) ?? "",
    brand_logo: localStorage.getItem(BRAND_LOGO_KEY) ?? "",
    language: localStorage.getItem(LANGUAGE_KEY) ?? "auto",
    brand_accent: localStorage.getItem(BRAND_ACCENT_KEY) ?? "",
  };
}
