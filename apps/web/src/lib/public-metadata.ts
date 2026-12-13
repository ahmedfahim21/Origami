import type { Metadata } from "next";

const pages = {
  "/": {
    title: "Origami for Mac — An AI app builder in your notch",
    description: "Turn selected tabs, notes and PDFs into interactive apps and desktop widgets. Explore a Jaipur itinerary, a college finder or a Kannada quiz without signing in.",
  },
  "/docs": {
    title: "Mac guide · Origami",
    description: "Set up Origami for Mac, review your sources in the notch and build your first app. Learn the keyboard shortcuts and add a widget to your desktop.",
  },
  "/privacy": {
    title: "Privacy policy · Origami",
    description: "Learn what stays on your Mac, what Origami sends for AI processing and what others can see when you share an app.",
  },
};

export function publicMetadata(path: keyof typeof pages): Metadata {
  const { title, description } = pages[path];
  const origin = "https://origami.ahmedfahim.dev";
  const url = new URL(path, origin).href;
  const images = [{
    url: origin + "/origami-for-mac.png",
    width: 1200, height: 630, type: "image/png",
    alt: "Origami for Mac — Turn what’s open into a little app.",
  }];
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "Origami", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
