export const motionTokens = {
  scale: {
    press: 0.96,
    subtlePress: 0.985,
    pop: 1.02,
  },
  duration: {
    instant: 0.12,
    fast: 0.18,
    normal: 0.26,
    slow: 0.42,
  },
} as const

export const springs = {
  snappy: {
    type: 'spring' as const,
    stiffness: 460,
    damping: 34,
    mass: 0.75,
  },
  smooth: {
    type: 'spring' as const,
    stiffness: 320,
    damping: 30,
    mass: 0.9,
  },
  gentle: {
    type: 'spring' as const,
    stiffness: 220,
    damping: 26,
    mass: 1,
  },
  sheet: {
    type: 'spring' as const,
    stiffness: 360,
    damping: 34,
    mass: 0.9,
  },
} as const

export const panelVariants = {
  initial: { opacity: 0, y: 12, filter: 'blur(3px)' },
  animate: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: springs.smooth,
  },
  exit: {
    opacity: 0,
    y: -6,
    filter: 'blur(2px)',
    transition: { duration: 0.14, ease: 'easeOut' as const },
  },
}

export const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
}

export const staggerItem = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: springs.smooth,
  },
}

export const listItemExit = {
  opacity: 0,
  scale: 0.96,
  y: -6,
  transition: { duration: 0.16, ease: 'easeOut' as const },
}
