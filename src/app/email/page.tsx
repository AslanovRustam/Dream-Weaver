"use client";

import { useEffect } from "react";

import { EmailGenApp } from "@/components/EmailGenApp";
import { AppHeader } from "@/components/AppHeader";
import { AppShell } from "@/components/AppShell";
import { SectionGate } from "@/components/SectionGate";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

export default function EmailPage() {
  const t = useT();
  useEffect(() => {
    document.title = t("email.docTitle");
  }, [t]);

  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        {t("email.loading")}
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <AppShell>
        <SectionGate id="email">
          <EmailGenApp />
        </SectionGate>
      </AppShell>
    </>
  );
}
