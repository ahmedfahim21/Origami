"use client";

import { Download } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { version, releases, macInstaller, macRequirements } from "@/lib/mac-release";

export function InstallSteps() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <ol className="list-decimal space-y-3 pl-5 marker:text-muted-foreground">
        <li>Open the DMG and drag Origami into Applications.</li>
        <li>Open Origami from Applications. If macOS can’t verify it, dismiss the alert.</li>
        <li>If blocked, and only if you trust this download, go to System Settings → Privacy &amp; Security → Open Anyway beside Origami. Confirm when asked.</li>
      </ol>
      <div className="rounded-2xl bg-muted px-4 py-3">
        Look for the folded paper in the menu bar. Press Control + Option + Space to get started.
      </div>
      <div className="text-xs leading-relaxed text-muted-foreground">
        This preview isn’t notarized by Apple. Stop if macOS reports damage or malware.{" "}
        <a className="underline underline-offset-2" href="https://support.apple.com/en-us/102445">Apple’s guide</a>
        {" · "}<a className="underline underline-offset-2" href={releases + "/tag/v" + version}>Release notes and checksums</a>
      </div>
    </div>
  );
}

export function MacDownload() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button asChild size="lg" className="h-12 rounded-full bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--ink)] hover:opacity-85 sm:px-6 sm:text-base">
          <a href={macInstaller} download><Download aria-hidden="true" /> Download for Mac</a>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl sm:max-w-[460px]">
        <Image src="/guide/origami.png" width={54} height={54} alt="" />
        <div className="space-y-1">
          <DialogTitle className="text-2xl font-normal tracking-tight">Install Origami</DialogTitle>
          <DialogDescription>v{version} · {macRequirements}</DialogDescription>
        </div>
        <InstallSteps />
        <a className="justify-self-start text-sm underline underline-offset-4" href={macInstaller} download>Download again</a>
      </DialogContent>
    </Dialog>
  );
}
