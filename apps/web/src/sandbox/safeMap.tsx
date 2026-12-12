import { MapPin } from "lucide-react";
import { Component, type ComponentProps, forwardRef, type ReactNode } from "react";

import * as maps from "@/components/ui/map";

/**
 * The map as generated apps get it: the same module, with Map behind its own error boundary.
 * A map can fail where the rest of the app is fine (no WebGL, tiles blocked); then only the map
 * is replaced, by a quiet notice the same size.
 */

class MapBoundary extends Component<{ children: ReactNode; className?: string }, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError(error: Error) {
    return { failed: error.message };
  }
  componentDidCatch(error: Error) {
    console.error("sandbox: the map couldn't be shown:", error.message);
  }
  render() {
    if (this.state.failed !== null) {
      return (
        <div className={`flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground ${this.props.className ?? ""}`}>
          <MapPin className="size-5" aria-hidden />
          <p>The map can't be shown in this browser.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

const SafeMap = forwardRef<maps.MapRef, ComponentProps<typeof maps.Map>>(function SafeMap(props, ref) {
  return (
    <MapBoundary className={props.className}>
      <maps.Map ref={ref} {...props} />
    </MapBoundary>
  );
});

export * from "@/components/ui/map";
export { SafeMap as Map };
