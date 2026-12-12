"use client";

/* From Cult UI (pnpm dlx shadcn add @cult-ui/prompt-composer). Base UI's Button swapped for <button>, so the kit uses one set of primitives. */
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from "react"

import { Warp, type WarpProps } from "@paper-design/shaders-react"
import { Paperclip, Send } from "lucide-react"
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "motion/react"

import { cn } from "cn"

/* ─── Shader avatar (inlined; no halo-search import) ─── */

const DEFAULT_WARP: Partial<WarpProps> = {
  // Origami's ember, not Cult UI's blue and pink.
  colors: ["#ffd8b0", "#f26b2a", "#ffb37a", "#c2410c", "#fff1e3"],
  distortion: 0.25,
  height: 720,
  proportion: 0.54,
  scale: 0.2,
  shape: "checks",
  shapeScale: 1,
  softness: 1,
  speed: 0.1,
  swirl: 0.8,
  swirlIterations: 10,
  width: 1280,
}

export type AiBlobWarpAvatarProps = Omit<ComponentProps<"div">, "children"> & {
  pulseDurationSec?: number
  warpProps?: Partial<WarpProps>
}

export const AiBlobWarpAvatar = forwardRef<
  HTMLDivElement,
  AiBlobWarpAvatarProps
>(function AiBlobWarpAvatarImpl(
  { className, pulseDurationSec = 5.2, warpProps, ...props },
  forwardedRef
) {
  const {
    className: _warpClassName,
    speed: warpSpeed,
    ...restWarpProps
  } = warpProps ?? {}
  const rootRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const inView = useInView(rootRef, {
    amount: 0.2,
    margin: "0px 0px -10% 0px",
  })
  const live = inView && !reduceMotion

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node
      if (typeof forwardedRef === "function") {
        forwardedRef(node)
      } else if (forwardedRef) {
        forwardedRef.current = node
      }
    },
    [forwardedRef]
  )

  const baseSpeed = warpSpeed ?? DEFAULT_WARP.speed ?? 1

  return (
    <div
      className={cn(
        "relative isolate size-8 overflow-hidden rounded-full bg-muted shadow-foreground/10 shadow-sm ring-1 ring-foreground/10",
        className
      )}
      ref={setRefs}
      {...props}
    >
      <motion.div
        animate={
          live
            ? {
                scale: [1, 1.055, 0.99, 1],
                rotate: [0, 2, -1.5, 0],
              }
            : { scale: 1, rotate: 0 }
        }
        aria-hidden
        className="pointer-events-none absolute inset-0 origin-center rounded-full"
        transition={{
          duration: pulseDurationSec,
          ease: "easeInOut",
          repeat: Number.POSITIVE_INFINITY,
        }}
      >
        <Warp
          {...DEFAULT_WARP}
          {...restWarpProps}
          speed={live ? baseSpeed : 0}
        />
      </motion.div>
    </div>
  )
})

AiBlobWarpAvatar.displayName = "AiBlobWarpAvatar"

const TRAILING_ACTION_DURATION_SEC = 0.2

const trailingMotionTransition = (reduceMotion: boolean) => ({
  duration: reduceMotion ? 0 : TRAILING_ACTION_DURATION_SEC,
  ease: "easeOut" as const,
})

const trailingCrossfade = (reduceMotion: boolean) => ({
  exit: {
    opacity: reduceMotion ? 1 : 0,
    scale: reduceMotion ? 1 : 0.88,
  },
  initial: {
    opacity: reduceMotion ? 1 : 0,
    scale: reduceMotion ? 1 : 0.88,
  },
})

function FieldSpinner({
  className,
  reduceMotion,
}: {
  className?: string
  reduceMotion: boolean
}) {
  return (
    <span
      className={cn(
        "inline-flex origin-center text-muted-foreground",
        !reduceMotion && "animate-spin",
        className
      )}
    >
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        focusable="false"
        viewBox="0 0 24 24"
      >
        <circle
          className="opacity-[0.22]"
          cx="12"
          cy="12"
          fill="none"
          r="9"
          stroke="currentColor"
          strokeWidth="2.25"
        />
        <circle
          cx="12"
          cy="12"
          fill="none"
          r="9"
          stroke="currentColor"
          strokeDasharray="14 42"
          strokeLinecap="round"
          strokeWidth="2.25"
        />
      </svg>
    </span>
  )
}

function TrailingLoadingSlot({ reduceMotion }: { reduceMotion: boolean }) {
  const cross = trailingCrossfade(reduceMotion)
  return (
    <motion.div
      animate={{ opacity: 1, scale: 1 }}
      aria-hidden
      className={cn(
        "absolute inset-0 flex items-center justify-center rounded-full",
        "pointer-events-none bg-muted text-muted-foreground shadow-foreground/10 shadow-sm ring-1 ring-foreground/10"
      )}
      exit={cross.exit}
      initial={cross.initial}
      key="composer-trailing-loading"
      layoutId="prompt-composer-trailing"
      transition={trailingMotionTransition(reduceMotion)}
    >
      <FieldSpinner reduceMotion={reduceMotion} />
    </motion.div>
  )
}

function TrailingSendSlot({
  reduceMotion,
  disabled,
  onClick,
}: {
  reduceMotion: boolean
  disabled: boolean
  onClick: () => void
}) {
  const cross = trailingCrossfade(reduceMotion)
  return (
    <motion.div
      animate={{ opacity: 1, scale: 1 }}
      className="absolute inset-0"
      exit={cross.exit}
      initial={cross.initial}
      key="composer-trailing-send"
      layoutId="prompt-composer-trailing"
      transition={trailingMotionTransition(reduceMotion)}
    >
      <button
        className={cn(
          "flex size-full min-h-10 min-w-10 select-none items-center justify-center rounded-full outline-none",
          "shadow-foreground/10 shadow-sm ring-1 ring-foreground/10 transition-[background-color,color,transform] duration-150 ease-out",
          "focus-visible:ring-2 focus-visible:ring-ring/35",
          "fine-hover:enabled:hover:bg-accent fine-hover:enabled:hover:text-accent-foreground",
          "enabled:active:scale-[0.96] motion-reduce:enabled:active:scale-100",
          disabled
            ? "pointer-events-none bg-muted/80 text-muted-foreground opacity-50"
            : "bg-primary text-primary-foreground fine-hover:hover:bg-primary/90"
        )}
        disabled={disabled}
        onClick={onClick}
        type="button"
      >
        <Send aria-hidden className="size-4 shrink-0" />
        <span className="sr-only">Send message</span>
      </button>
    </motion.div>
  )
}

export interface PromptComposerProps
  extends Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    "onResize" | "children"
  > {
  isLoading?: boolean
  loadingText?: string
  /** Fires when the user clicks Send or presses ⌘/Ctrl+Enter (unless `disabled` / loading / empty). */
  onSend?: () => void
  /** When set, an attach control is shown (unless `showAttach` is false). */
  onAttach?: () => void
  showAttach?: boolean
  /** Grow height with content up to `maxAutoGrowPx`. */
  autoGrow?: boolean
  maxAutoGrowPx?: number
  /** One line, with Send beside it: for a box that sits over content. (Added for Origami.) */
  compact?: boolean
}

export const PromptComposer = forwardRef<
  HTMLTextAreaElement,
  PromptComposerProps
>(
  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: mirrors search/composer surface; splitting would obscure the single-field API.
  function PromptComposerImpl(
    {
      className,
      value,
      onChange,
      placeholder = "Write a prompt…",
      isLoading = false,
      loadingText = "Sending…",
      disabled,
      readOnly,
      onSend,
      onAttach,
      showAttach,
      autoGrow = true,
      maxAutoGrowPx = 280,
      compact = false,
      onKeyDown,
      ...props
    },
    forwardedRef
  ) {
    const [internalValue, setInternalValue] = useState("")
    const [isTypingBurst, setIsTypingBurst] = useState(false)
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
      null
    )
    const reduceMotion = useReducedMotion() ?? false
    const fieldId = useId()

    const setRefs = useCallback(
      (node: HTMLTextAreaElement | null) => {
        textareaRef.current = node
        if (typeof forwardedRef === "function") {
          forwardedRef(node)
        } else if (forwardedRef) {
          forwardedRef.current = node
        }
      },
      [forwardedRef]
    )

    const currentValue = value === undefined ? internalValue : value
    const hasValue = String(currentValue).trim().length >= Math.max(1, props.minLength ?? 1)
    const canSend = hasValue && !isLoading && !disabled && !readOnly

    const showAttachControl = (showAttach ?? !!onAttach) && !!onAttach

    useEffect(() => {
      return () => {
        if (typingIdleTimerRef.current) {
          clearTimeout(typingIdleTimerRef.current)
        }
      }
    }, [])

    const adjustHeight = useCallback(() => {
      const el = textareaRef.current
      if (!(el && autoGrow)) {
        return
      }
      el.style.height = "auto"
      const next = Math.min(el.scrollHeight, maxAutoGrowPx)
      el.style.height = `${next}px`
    }, [autoGrow, maxAutoGrowPx])

    // biome-ignore lint/correctness/useExhaustiveDependencies: rerun when controlled `value` changes from parent (not only via onChange).
    useEffect(() => {
      adjustHeight()
    }, [adjustHeight, currentValue])

    const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
      if (onChange) {
        onChange(e)
      } else {
        setInternalValue(e.target.value)
      }

      if (!reduceMotion) {
        if (typingIdleTimerRef.current) {
          clearTimeout(typingIdleTimerRef.current)
        }
        setIsTypingBurst(true)
        typingIdleTimerRef.current = setTimeout(() => {
          setIsTypingBurst(false)
          typingIdleTimerRef.current = null
        }, 420)
      }
    }

    const fireSend = useCallback(() => {
      if (!canSend) {
        return
      }
      onSend?.()
    }, [canSend, onSend])

    const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
      onKeyDown?.(e)
      if (e.defaultPrevented || e.nativeEvent.isComposing) {
        return
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        fireSend()
      }
    }

    const { avatarPulseSec, avatarWarpSpeed } = useMemo(() => {
      if (isLoading) {
        return { avatarPulseSec: 1.65, avatarWarpSpeed: 3.45 }
      }
      if (isTypingBurst) {
        return { avatarPulseSec: 2.65, avatarWarpSpeed: 2.65 }
      }
      return { avatarPulseSec: 5.2, avatarWarpSpeed: 1.15 }
    }, [isLoading, isTypingBurst])

    const sendSlot = (
      <div className="relative size-10 shrink-0">
        <AnimatePresence initial={false} mode="popLayout">
          {isLoading ? (
            <TrailingLoadingSlot reduceMotion={reduceMotion} />
          ) : (
            <TrailingSendSlot
              disabled={!canSend}
              onClick={fireSend}
              reduceMotion={reduceMotion}
            />
          )}
        </AnimatePresence>
      </div>
    )

    return (
      <div className={cn("relative w-full max-w-2xl", className)}>
        <div
          aria-busy={isLoading || undefined}
          className={cn(
            "relative flex flex-col gap-2 rounded-2xl border border-border bg-card shadow-sm",
            "focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25",
            "motion-safe:transition-shadow motion-safe:duration-150",
            compact ? "px-3 py-2" : "px-4 py-3"
          )}
        >
          <div className={cn("flex min-h-0 gap-3", compact && "items-center")}>
            <AiBlobWarpAvatar
              className="mt-0.5 shrink-0"
              pulseDurationSec={avatarPulseSec}
              warpProps={{ speed: avatarWarpSpeed }}
            />

            <div className={cn("relative min-w-0 flex-1", compact ? "min-h-7" : "min-h-[7.5rem]")}>
              <textarea
                {...props}
                aria-label={props["aria-label"] ?? "Message"}
                className={cn(
                  "w-full resize-none bg-transparent text-base text-foreground leading-relaxed antialiased outline-none",
                  "caret-foreground placeholder:text-muted-foreground",
                  (isLoading || disabled) &&
                    "text-transparent caret-transparent"
                )}
                disabled={disabled}
                id={props.id ?? fieldId}
                onChange={(e) => {
                  handleChange(e)
                  queueMicrotask(adjustHeight)
                }}
                onKeyDown={handleKeyDown}
                placeholder={isLoading ? "" : placeholder}
                readOnly={readOnly || isLoading}
                ref={setRefs}
                rows={props.rows ?? (compact ? 1 : 4)}
                value={currentValue}
              />
              {isLoading && (
                <span role="status" className="pointer-events-none absolute inset-x-0 top-0 truncate text-muted-foreground leading-relaxed">
                  {loadingText}
                </span>
              )}
            </div>
            {compact && sendSlot}
          </div>

          {!compact && (
          <div className="flex items-center justify-end gap-2 border-border/50 border-t pt-2">
            {showAttachControl ? (
              <button
                className={cn(
                  "flex min-h-10 min-w-10 shrink-0 select-none items-center justify-center rounded-full outline-none",
                  "bg-muted text-muted-foreground shadow-foreground/10 shadow-sm ring-1 ring-foreground/10",
                  "transition-[background-color,color,transform] duration-150 ease-out",
                  "fine-hover:hover:bg-accent fine-hover:hover:text-accent-foreground",
                  "focus-visible:ring-2 focus-visible:ring-ring/35",
                  "enabled:active:scale-[0.96] motion-reduce:enabled:active:scale-100",
                  (disabled || isLoading) && "pointer-events-none opacity-40"
                )}
                disabled={disabled || isLoading}
                onClick={onAttach}
                type="button"
              >
                <Paperclip aria-hidden className="size-4 shrink-0" />
                <span className="sr-only">Attach file</span>
              </button>
            ) : null}

            {sendSlot}
          </div>
          )}
        </div>
      </div>
    )
  }
)
