import { useEffect } from 'react'
import { motion } from 'motion/react'
import { SholatCamLogo } from './SholatCamLogo'
import { springs } from '../lib/motionTokens'

interface SplashEntranceProps {
  onComplete: () => void
}

export function SplashEntrance({ onComplete }: SplashEntranceProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 920)
    return () => window.clearTimeout(timer)
  }, [onComplete])

  return (
    <motion.div
      key="splash-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.985, filter: 'blur(4px)' }}
      transition={springs.smooth}
      className="relative flex min-h-dvh flex-col items-center justify-center gap-5 overflow-hidden bg-[var(--bg-app)] px-6 text-center"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-64 w-64 rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 72%)' }}
      />

      <motion.div
        initial={{ scale: 0.88, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={springs.snappy}
        className="relative"
      >
        <SholatCamLogo size={88} animate />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.smooth, delay: 0.2 }}
        className="relative space-y-1.5"
      >
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Sholat<span className="text-[var(--accent)]">Cam</span>
        </h1>
        <p className="font-mono-nums text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
          sholat.naan.my.id · Jurnal Ibadah Digital
        </p>
      </motion.div>
    </motion.div>
  )
}
