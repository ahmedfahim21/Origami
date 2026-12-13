"use client"

import { type ReactNode, useId, useState } from "react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"

type Tab = {
  id: number
  label: string
  content: ReactNode
}

interface OgImageSectionProps {
  tabs: Tab[]
  className?: string
  /** Outer container radius (e.g. `rounded-lg`) */
  rounded?: string
  /** Inner tab/bubble radius — should be outer radius minus container padding (~3px) */
  roundedInner?: string
  onChange?: () => void
}

function DirectionAwareTabs({
  tabs,
  className,
  rounded,
  roundedInner,
  onChange,
}: OgImageSectionProps) {
  const [selected, setSelected] = useState(tabs[0]?.id)
  const [direction, setDirection] = useState(0)
  const active = tabs.find(tab => tab.id === selected) ?? tabs[0]
  const group = useId()
  const reduce = useReducedMotion()
  if (!active) return null

  return (
    <div className="flex w-full min-w-0 flex-col items-center">
      <div role="tablist" aria-label="Sections"
        className={cn("flex max-w-full flex-wrap gap-1 rounded-2xl bg-muted p-1", className, rounded)}>
        {tabs.map((tab, index) => (
          <button
            type="button"
            key={tab.id}
            role="tab"
            id={group + "-" + tab.id}
            aria-selected={active.id === tab.id}
            aria-controls={group}
            tabIndex={active.id === tab.id ? 0 : -1}
            onKeyDown={event => {
              const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
              if (next === undefined) return
              event.preventDefault()
              const target = tabs[(next + tabs.length) % tabs.length]
              const button = document.getElementById(group + "-" + target.id)
              button?.focus()
              button?.click()
            }}
            onClick={event => {
              if (tab.id === active.id) return
              setDirection(event.detail ? Math.sign(index - tabs.indexOf(active)) : 0)
              setSelected(tab.id)
              onChange?.()
            }}
            className={cn("min-h-9 min-w-0 rounded-xl px-3 py-1.5 text-sm wrap-anywhere text-muted-foreground hover:text-foreground focus-visible:ring-2 aria-selected:bg-card aria-selected:text-foreground aria-selected:shadow-sm pointer-coarse:min-h-11", roundedInner)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={group} aria-labelledby={group + "-" + active.id} tabIndex={0} className="w-full min-w-0 p-1">
        <motion.div key={active.id}
          initial={reduce || !direction ? false : { opacity: 0.7, x: 6 * direction }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}>
          {active.content}
        </motion.div>
      </div>
    </div>
  )
}
export { DirectionAwareTabs }
