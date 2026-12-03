import { useEffect } from 'react'
import { motion } from 'motion/react'
import { SholatCamLogo } from './SholatCamLogo'
import { springs } from '../lib/motionTokens'

interface SplashEntranceProps {
  onComplete: () => void
}

export function SplashEntrance({ onComplete }: SplashEntranceProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 1350)
    return () => window.clearTimeout(timer)
  }, [onComplete])

  return (
    <motion.div
      key="splash-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={springs.smooth}
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--bg-app)] px-6 text-center"
    >
      <SholatCamLogo size={88} animate />

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.smooth, delay: 0.35 }}
        className="space-y-1"
      >
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Sholat<span className="text-[var(--accent)]">Cam</span>
        </h1>
        <p className="text-xs text-[var(--text-muted)]">
          GPS Map Hanan · Dokumentasi Ibadah
        </p>
      </motion.div>
    </motion.div>
  )
}
