export const motionTokens = {
  scale: {
    press: 0.96,
    pop: 1.02,
  },
  duration: {
    fast: 0.16,
    normal: 0.26,
    slow: 0.4,
  },
} as const

export const springs = {
  snappy: {
    type: 'spring' as const,
    stiffness: 420,
    damping: 32,
    mass: 0.8,
  },
  smooth: {
    type: 'spring' as const,
    stiffness: 300,
    damping: 28,
    mass: 0.9,
  },
  gentle: {
    type: 'spring' as const,
    stiffness: 220,
    damping: 26,
    mass: 1,
  },
} as const

export const panelVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
}

export const staggerContainer = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.05,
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
