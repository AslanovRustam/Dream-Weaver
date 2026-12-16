"use client";

import { useEffect } from "react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { BannerTemplateCatalog } from "@/components/BannerTemplateCatalog";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

// Вход в «Слои»: тот же каталог шаблонов, выбор открывает /banner-layers.
export default function LayersTemplatesPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("banner.pages.layersTemplatesTitle");
  }, [t]);

  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("banner.common.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <BannerTemplateCatalog editorRoute="/banner-layers" />
      </AppShell>
    </>
  );
}
