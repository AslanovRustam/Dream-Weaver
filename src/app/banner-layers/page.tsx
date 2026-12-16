"use client";

import { useEffect } from "react";

import { ImageGenApp } from "@/components/ImageGenApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function BannerLayersPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("banner.pages.layersTitle");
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
        <ImageGenApp resizeMode="layers" />
      </AppShell>
    </>
  );
}
