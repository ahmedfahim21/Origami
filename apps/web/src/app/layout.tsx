import "./globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { WebAnalytics } from "@/components/origami/analytics";
import { ThemeProvider } from "@/components/origami/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export const metadata: Metadata = {
  title: { default: "Origami for Mac", template: "%s · Origami" },
  applicationName: "Origami",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <ThemeProvider>
          <TooltipProvider delayDuration={250}>{children}</TooltipProvider>
          <Toaster position="bottom-right" />
        </ThemeProvider>
        <WebAnalytics />
      </body>
    </html>
  );
}
