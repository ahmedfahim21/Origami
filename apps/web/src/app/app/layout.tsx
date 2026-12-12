"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { AppSidebar } from "@/components/origami/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

/** Everything signed in: your apps down the side. proxy.ts sends anyone signed out to /login. */
export default function SignedIn({ children }: { children: ReactNode }) {
  // Navigating away here could discard an unfinished selection or interrupt a live stream.
  if (usePathname() === "/app/from-mac") return <>{children}</>;
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}
