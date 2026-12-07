import { useEffect } from 'react'
import { motion } from 'motion/react'
import { SholatCamLogo } from './SholatCamLogo'
import { springs } from '../lib/motionTokens'

interface SplashEntranceProps {
  onComplete: () => void
}

export function SplashEntrance({ onComplete }: SplashEntranceProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 880)
    return () => window.clearTimeout(timer)
  }, [onComplete])

  return (
    <motion.div
      key="splash-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={springs.smooth}
      className="relative flex min-h-dvh flex-col items-center justify-center gap-5 bg-[var(--bg-app)] px-6 text-center"
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={springs.snappy}
      >
        <SholatCamLogo size={84} animate />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.smooth, delay: 0.18 }}
        className="space-y-1.5"
      >
        <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Sholat<span className="text-[var(--accent)]">Cam</span>
        </h1>
        <p className="font-mono-nums text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
          sholat.naan.my.id · Jurnal Ibadah Digital
        </p>
      </motion.div>
    </motion.div>
  )
}
