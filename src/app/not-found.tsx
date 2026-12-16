"use client";

import Link from "next/link";

import { useT } from "@/lib/i18n";

// Ported from __root.tsx NotFoundComponent.
export default function NotFound() {
  const t = useT();
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="ds-aurora" aria-hidden />
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("pages.common.notFound.title")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("pages.common.notFound.body")}
        </p>
        <div className="mt-6">
          <Link href="/" className="ds-btn ds-btn-primary min-h-11 w-full px-4 sm:w-auto">
            {t("pages.common.toHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
