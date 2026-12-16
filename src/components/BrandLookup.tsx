"use client";

// "Найти по сайту" — a small reusable field: given the brand's website URL/
// domain directly (no name search — deliberately not guessing), it extracts
// the logo and reads off an accent colour + visual-style descriptor from it
// (see /api/brand-lookup for the full pipeline). Drop this next to any
// generator's own Бренд/Логотип fields — each one owns its own brand state
// (there's no single global "settings" screen for it), so this component
// only reports what it found via onFound; the caller decides what to do
// with it.
import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { lookupBrand, BrandLookupError, type BrandLookupResult } from "@/lib/brandLookup";
import { looksLikeUrl, nameFromHost } from "@/lib/brandExtract";
import { prepareLogo } from "@/lib/imageCompress";
import { useT } from "@/lib/i18n";

export type BrandLookupFound = {
  brandName: string;
  /** PNG с прозрачностью, без полей, до 1024 px (prepareLogo) — готов к работе. */
  logoDataUrl: string;
  accentHex: string;
  style: string;
  palette: string[];
  isCleanLogo: boolean;
};

export function BrandLookup({
  onFound,
  className = "",
}: {
  onFound: (found: BrandLookupFound) => void;
  className?: string;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastStyle, setLastStyle] = useState("");
  const [lastPalette, setLastPalette] = useState<string[]>([]);

  const run = async () => {
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setError("");
    try {
      const r: BrandLookupResult = await lookupBrand(q);
      const logoDataUrl = await prepareLogo(r.logo_data_url).catch(() => r.logo_data_url);
      setLastStyle(r.style);
      setLastPalette(r.palette);
      onFound({
        // Адрес вместо названия (старый сервер, SPA без title) — название из домена.
        brandName: !r.brand_name || looksLikeUrl(r.brand_name) ? nameFromHost(r.site_url || q) : r.brand_name,
        logoDataUrl,
        accentHex: r.accent_color_hex,
        style: r.style,
        palette: r.palette,
        isCleanLogo: r.is_clean_logo,
      });
      toast[r.is_clean_logo ? "success" : "warning"](
        r.is_clean_logo
          ? t("pages.brand.found")
          : t("pages.brand.notClean"),
      );
    } catch (e) {
      setError(
        e instanceof BrandLookupError ? e.message : t("pages.brand.fail"),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={className}>
      <label className="block text-xs font-medium text-foreground/70">
        {t("pages.brand.label")}
      </label>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void run();
            }
          }}
          placeholder={t("pages.brand.placeholder")}
          className="w-full rounded-md border border-border bg-elevated px-3 py-2 text-sm outline-none focus:border-foreground"
        />
        <button
          type="button"
          onClick={() => void run()}
          disabled={!query.trim() || loading}
          aria-label={t("pages.brand.find")}
          title={t("pages.brand.findTitle")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-foreground/70 transition hover:border-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
        </button>
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-[color:var(--status-error,#f87171)]">{error}</p>
      ) : lastStyle ? (
        <div className="mt-1.5 flex items-center gap-1.5">
          {lastPalette.map((hex, i) => (
            <span
              key={i}
              className="h-3 w-3 shrink-0 rounded-full border border-white/20"
              style={{ backgroundColor: hex }}
            />
          ))}
          <p className="ds-micro text-foreground/60">{lastStyle}</p>
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-foreground/50">
          {t("pages.brand.hint")}
        </p>
      )}
    </div>
  );
}
