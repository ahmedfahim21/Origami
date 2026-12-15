import { macInstaller, macRequirements } from "@/lib/mac-release";
import { InstallSteps } from "@/components/origami/mac-download";
import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";
import { Ideas } from "./ideas";

export const metadata = publicMetadata("/docs");

const steps = [
  ["Space", "Create a tool", "Select text or open a few tabs. Check the sources in the notch and deselect anything private. Choose a suggestion or describe your goal. Press Return and answer any follow-up. In the workspace, check a value against its source, then ask for a change."],
  ["X", "Capture an area", "Drag over a table or a paragraph. Origami reads text on your Mac. If there’s too little text, the image itself can go to the model. Review the crop before submitting."],
  ["C", "Collect on your Mac", "Compare amounts, review dates or copy links from visible windows. Select text to create a widget. Refresh after switching apps. Collect works offline."],
  ["W", "Keep a widget", "Select text and choose Desktop widget. In a saved app, click the folded checklist in the toolbar. Pick a layout and size. Medium uses Slot 1, small Slot 2, large Slot 3 and extra large Slot 4. For plans, choose Progress and the metric to track. Confirm Publish or Replace. Right-click the desktop → Edit Widgets → Origami and add the matching slot once. A dashed outline means the slot is available. Linked follows saved changes. Snapshot stays fixed. For a separate window, choose More → Open floating window."],
];

export default function Guide() {
  return <>
    <h1>Your first tool on Mac</h1>
    <section id="install" className="mt-8 max-w-2xl scroll-mt-6 space-y-5">
      <h2>Install Origami</h2>
      <div><a href={macInstaller} download>Download for Mac</a> · {macRequirements}</div>
      <InstallSteps />
      <p>Choose Check Permissions from the menu bar to enable Accessibility for selections or Screen Recording for captures.</p>
    </section>
    <section className="mt-12">
      <h2>Try a prompt</h2>
      <p>Copy one, open the matching sources and press Control + Option + Space.</p>
      <Ideas />
    </section>
    <section className="mt-10">
      <h2>Hold Control + Option and press…</h2>
      <dl className="mt-4 divide-y border-y">
        {steps.map(([key, name, description]) => <div key={key} className="grid gap-3 py-5 sm:grid-cols-[15rem_1fr]">
          <dt className="flex items-baseline gap-4"><kbd className="min-w-16 rounded-lg border bg-card px-2 py-1 text-center text-sm shadow-xs">{key}</kbd>{name}</dt>
          <dd className="text-muted-foreground">{description}</dd>
        </div>)}
      </dl>
    </section>
    <h2 className="mt-10">Return to your work</h2>
    <p className="mt-2 max-w-2xl">Use the clock in the notch or Open Workspace in the menu bar. For a custom export, choose Use in apps and widgets and review the OpenUIApple preview. Check <Link href="/privacy">what sharing reveals</Link> before creating a link.</p>
  </>;
}
