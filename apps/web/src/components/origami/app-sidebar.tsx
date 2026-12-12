"use client";

import type { Idea } from "@origami/core";
import { OrigamiMark } from "@origami/core/kit";
import { BookOpen, ChevronsUpDown, ListChecks, LogOut, Plus, Puzzle, Scale, Settings, Share2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback } from "react";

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
import { useApi, useOnChange } from "@/lib/client/useApi";
import type { ApiAppSummary, ApiTask } from "@/lib/rows";

import { UsageMeter } from "./usage-meter";

export const KIND_ICON = { decide: Scale, plan: ListChecks, learn: BookOpen } as const;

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
  const tasks = useApi<{ tasks: Pick<ApiTask, "id" | "title" | "updatedAt">[] }>("tasks");
  const apps = useApi<{ apps: ApiAppSummary[] }>("apps");
  const me = useApi<Me>("me");
  useOnChange(
    useCallback(() => {
      tasks.reload();
      apps.reload();
    }, [tasks.reload, apps.reload]),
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
            <SidebarMenuButton asChild tooltip="New task" isActive={path === "/app"}>
              <Link href="/app">
                <Plus /> New task
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Tasks</SidebarGroupLabel>
          <SidebarMenu>
            {tasks.loading ? <Loading /> : null}
            {tasks.error && <p className="px-2 text-xs text-destructive">{tasks.error.message}</p>}
            {tasks.data?.tasks.length === 0 && <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Your searches will be kept here.</p>}
            {tasks.data?.tasks.map((t) => (
              <SidebarMenuItem key={t.id}>
                <SidebarMenuButton asChild tooltip={t.title} isActive={path === `/app/tasks/${t.id}`}>
                  <Link href={`/app/tasks/${t.id}`}>
                    <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" aria-hidden />
                    <span className="truncate">{t.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarMenu>
            {apps.loading ? <Loading /> : null}
            {apps.error && <p className="px-2 text-xs text-destructive">{apps.error.message}</p>}
            {apps.data?.apps.length === 0 && <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Apps you build will show up here.</p>}
            {apps.data?.apps.map((a) => {
              const Icon = KIND_ICON[(a.idea as Idea).kind];
              return (
                <SidebarMenuItem key={a.id}>
                  <SidebarMenuButton asChild tooltip={a.title} isActive={path === `/app/apps/${a.id}`}>
                    <Link href={`/app/apps/${a.id}`}>
                      <Icon className="text-brand" />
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
                <DropdownMenuItem asChild>
                  <Link href="/connect">
                    <Puzzle /> Connect the Chrome extension
                  </Link>
                </DropdownMenuItem>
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

