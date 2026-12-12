import type { ReactNode } from "react";

import { AppSidebar } from "@/components/origami/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

/** Everything signed in: tasks and apps down the side. proxy.ts sends anyone signed out to /login. */
export default function SignedIn({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}
