"use client";

import { flavorOf, OrigamiMark, Ori } from "@origami/core/kit";
import { ChevronsUpDown, LogOut, Plus, Settings, Share2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
} from "@/components/ui/sidebar";
import { ThemeSubmenu } from "@/components/origami/theme";
import { announce, useApi, useOnChange } from "@/lib/client/useApi";
import type { ApiAppSummary } from "@/lib/rows";

import { workspace, notifyWorkspace } from "@/lib/client/workspace";
import { UsageMeter } from "./usage-meter";


interface Me {
  id: string;
  email: string | null;
  plan: string;
  about: string;
}

function Loading() {
  return (
    <>
      {Array.from({ length: 4 }, (_, i) => (
        <SidebarMenuItem key={i}>
          <SidebarMenuSkeleton showIcon />
        </SidebarMenuItem>
      ))}
    </>
  );
}

export function AppSidebar() {
  const path = usePathname();
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    setDesktop(!!workspace());
    if (path === "/app" || path === "/app/settings") {
      notifyWorkspace({ type: "state", title: path === "/app" ? "Library" : "Settings", busy: false, built: false });
    }
  }, [path]);
  useEffect(() => {
    if (!desktop) return;
    window.addEventListener("focus", announce);
    return () => window.removeEventListener("focus", announce);
  }, [desktop]);
  const apps = useApi<{ apps: ApiAppSummary[] }>("apps");
  const me = useApi<Me>("me");
  useOnChange(
    useCallback(() => {
      apps.reload();
    }, [apps.reload]),
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="Origami">
              <Link href="/app">
                <OrigamiMark className="size-6 shrink-0" />
                <span className="text-base tracking-tight">Origami</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="New app" isActive={!desktop && path === "/app"}>
              {desktop ? <button onClick={() => notifyWorkspace({ type: "capture" })}>
                <Plus /> New from Mac
              </button> : <Link href="/app">
                <Plus /> New app
              </Link>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarMenu>
            {apps.loading ? <Loading /> : null}
            {apps.error && <p className="px-2 text-xs text-destructive">{apps.error.message}</p>}
            {apps.data?.apps.length === 0 && <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Apps you build will show up here.</p>}
            {apps.data?.apps.map((a) => {
              return (
                <SidebarMenuItem key={a.id}>
                  <SidebarMenuButton asChild tooltip={a.title} isActive={path === `/app/apps/${a.id}`}>
                    <Link href={`/app/apps/${a.id}`}>
                      <Ori flavor={flavorOf(a.title)} mood="still" className="size-4 shrink-0" />
                      <span className="truncate">{a.title}</span>
                      {a.shareId && <Share2 className="ml-auto size-3 text-muted-foreground" aria-label="Shared" />}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="group-data-[collapsible=icon]:hidden">
          <UsageMeter />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Account">
                  <Avatar className="size-7 rounded-md">
                    <AvatarFallback className="rounded-md bg-brand/15 text-xs text-brand">{(me.data?.email ?? "?").slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0 flex-1 text-left text-xs leading-tight">
                    <span className="truncate">{me.data?.email ?? "Loading…"}</span>
                    <span className="text-muted-foreground capitalize">{me.data ? `${me.data.plan} plan` : ""}</span>
                  </span>
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-60">
                <DropdownMenuLabel className="truncate text-xs text-muted-foreground">{me.data?.email}</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href="/app/settings">
                    <Settings /> Settings and allowance
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/docs">Mac guide</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/privacy">Privacy policy</Link></DropdownMenuItem>
                <ThemeSubmenu />
                <DropdownMenuSeparator />
                <form action="/auth/signout" method="post">
                  <DropdownMenuItem asChild>
                    <button type="submit" className="w-full">
                      <LogOut /> Sign out
                    </button>
                  </DropdownMenuItem>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

