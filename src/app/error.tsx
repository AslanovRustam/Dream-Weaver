"use client";

import { useEffect } from "react";
import { useT } from "@/lib/i18n";

// Ported from __root.tsx ErrorComponent. Next.js route-segment error
// boundary: receives { error, reset }. "Try again" calls reset() (re-renders
// the segment) instead of TanStack's router.invalidate().
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="ds-aurora" aria-hidden />
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("pages.common.error.title")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("pages.common.error.body")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => reset()} className="ds-btn ds-btn-primary min-h-11 px-4">
            {t("pages.common.error.reload")}
          </button>
          <a href="/" className="ds-btn ds-btn-secondary min-h-11 px-4">
            {t("pages.common.toHome")}
          </a>
        </div>
      </div>
    </div>
  );
}
