import type { Metadata } from "next";

import { NotchView } from "@/components/origami/notch-view";

export const metadata: Metadata = { title: "Notch" };

/** The app area of the Mac app's notch panel. The panel draws its own header and controls around it. */
export default function Notch() {
  return <NotchView />;
}
