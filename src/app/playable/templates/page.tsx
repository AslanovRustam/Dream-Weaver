"use client";

import { useEffect } from "react";

import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { SectionGate } from "@/components/SectionGate";
import { PlayableTemplateCatalog } from "@/components/playable/PlayableTemplateCatalog";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

// Вход в генератор плейблов — каталог шаблонов, как /banner/templates.
// Плитка открывает редактор (/playable?pick=<id>), а его левая колонка ведёт обратно.
export default function PlayableTemplatesPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("playable.docTitleTemplates");
  }, [t]);

  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("playable.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <SectionGate id="playable">
          <PlayableTemplateCatalog />
        </SectionGate>
      </AppShell>
    </>
  );
}
