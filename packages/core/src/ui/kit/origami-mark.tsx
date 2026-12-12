import { cn } from "cn";

/** The same small paper cutout Next serves as the site icon. */
export function OrigamiMark({ className }: { className?: string }) {
  return (
    <img
      alt=""
      width={32}
      height={32}
      src="/icon.png"
      className={cn("size-7 shrink-0 object-contain drop-shadow-sm", className)}
    />
  );
}
