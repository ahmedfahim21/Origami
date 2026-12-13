'use client'
import React, { type ReactNode } from 'react'
import { LazyMotion, domAnimation, m, useReducedMotion, type Variants } from 'motion/react'

export type PresetType = 'fade' | 'slide' | 'scale' | 'blur' | 'blur-slide' | 'zoom' | 'flip' | 'bounce' | 'rotate' | 'swing'

export type AnimatedGroupProps = {
    children: ReactNode
    className?: string
    variants?: {
        container?: Variants
        item?: Variants
    }
    preset?: PresetType
    as?: React.ElementType
    asChild?: React.ElementType
}

const defaultContainerVariants: Variants = {
    visible: {
        transition: {
            staggerChildren: 0.03,
        },
    },
}

const defaultItemVariants: Variants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { duration: 0.18, ease: "easeOut" } },
}

const presetVariants: Record<PresetType, Variants> = {
    fade: {},
    slide: {
        hidden: { y: 8 },
        visible: { y: 0 },
    },
    scale: {
        hidden: { scale: 0.97 },
        visible: { scale: 1 },
    },
    blur: {
        hidden: { filter: 'blur(4px)' },
        visible: { filter: 'blur(0px)' },
    },
    'blur-slide': {
        hidden: { filter: 'blur(4px)', y: 8 },
        visible: { filter: 'blur(0px)', y: 0 },
    },
    zoom: {
        hidden: { scale: 0.96 },
        visible: {
            scale: 1,
            transition: { type: 'spring', duration: 0.24, bounce: 0 },
        },
    },
    flip: {
        hidden: { rotateX: -12 },
        visible: {
            rotateX: 0,
            transition: { type: 'spring', duration: 0.24, bounce: 0 },
        },
    },
    bounce: {
        hidden: { y: -8 },
        visible: {
            y: 0,
            transition: { type: 'spring', duration: 0.24, bounce: 0 },
        },
    },
    rotate: {
        hidden: { rotate: -6 },
        visible: {
            rotate: 0,
            transition: { type: 'spring', duration: 0.24, bounce: 0 },
        },
    },
    swing: {
        hidden: { rotate: -10 },
        visible: {
            rotate: 0,
            transition: { type: 'spring', duration: 0.24, bounce: 0 },
        },
    },
}

const addDefaultVariants = (variants: Variants) => ({
    hidden: { ...defaultItemVariants.hidden, ...variants.hidden },
    visible: { ...defaultItemVariants.visible, ...variants.visible },
})

function AnimatedGroup({ children, className, variants, preset, as = 'div', asChild = 'div' }: AnimatedGroupProps) {
    const reduce = useReducedMotion()
    const count = React.Children.count(children)
    const selectedVariants = {
        item: addDefaultVariants(preset ? presetVariants[preset] : {}),
        container: count > 6 ? {} : defaultContainerVariants,
    }
    const containerVariants = variants?.container || selectedVariants.container
    const itemVariants = variants?.item || selectedVariants.item

    const MotionComponent = React.useMemo(() => m.create(as as keyof React.JSX.IntrinsicElements), [as])

    const MotionChild = React.useMemo(() => m.create(asChild as keyof React.JSX.IntrinsicElements), [asChild])

    return (
        <LazyMotion features={domAnimation}>
        <MotionComponent
            initial={reduce ? false : "hidden"}
            animate="visible"
            variants={containerVariants}
            className={className}>
            {React.Children.map(children, (child) => (
                <MotionChild variants={itemVariants}>
                    {child}
                </MotionChild>
            ))}
        </MotionComponent>
        </LazyMotion>
    )
}

export { AnimatedGroup }
