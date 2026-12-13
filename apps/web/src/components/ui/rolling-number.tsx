"use client"

import { useEffect } from "react"
import { motion, MotionValue, useSpring, useReducedMotion, useTransform } from "motion/react"

interface RollingNumberProps {
  value: number
  mass?: number
  stiffness?: number
  damping?: number
  precision?: number
  format?: (value: number) => string
  onAnimationStart?: () => void
  onAnimationComplete?: () => void
}

export function RollingNumber({
  value,
  mass = 0.8,
  stiffness = 420,
  damping = 37,
  precision = 0,
  format = (num) => num.toLocaleString(),
  onAnimationStart,
  onAnimationComplete,
}: RollingNumberProps) {
  const reduce = useReducedMotion()
  const spring = useSpring(value, { mass, stiffness, damping })
  const display: MotionValue<string> = useTransform(spring, (current) =>
    format(parseFloat(current.toFixed(precision)))
  )

  useEffect(() => {
    if (spring.get() === value && !spring.isAnimating()) return
    onAnimationStart?.()
    if (reduce) {
      spring.jump(value)
      onAnimationComplete?.()
      return
    }
    const stop = spring.on("animationComplete", () => onAnimationComplete?.())
    spring.set(value)
    return stop
  }, [spring, value, reduce, onAnimationStart, onAnimationComplete])

  const exact = format(parseFloat(value.toFixed(precision)))
  return <span className="tabular-nums">
    <span className="sr-only">{exact}</span>
    <motion.span aria-hidden="true">{reduce ? exact : display}</motion.span>
  </span>
}
