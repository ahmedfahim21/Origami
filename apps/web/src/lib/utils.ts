import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Class names, merged so later Tailwind classes win. What every shadcn component imports. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
