import { Camera, Image as ImageIcon, Send } from 'lucide-react'
import { motion } from 'motion/react'
import { springs } from '../lib/motionTokens'

export type AppMode = 'camera' | 'gallery' | 'submit'

interface ModeTabsProps {
  mode: AppMode
  onChange: (mode: AppMode) => void
  hasPhoto: boolean
  batchCount?: number
}

const TABS: Array<{ id: AppMode; label: string; icon: typeof Camera }> = [
  { id: 'camera', label: 'Kamera', icon: Camera },
  { id: 'gallery', label: 'Galeri', icon: ImageIcon },
  { id: 'submit', label: 'Kirim Form', icon: Send },
]

export function ModeTabs({
  mode,
  onChange,
  hasPhoto,
  batchCount = 0,
}: ModeTabsProps) {
  return (
    <nav
      aria-label="Mode utama"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon
        const active = mode === tab.id
        const showDot = tab.id === 'submit' && hasPhoto && !active

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              active
                ? 'text-[var(--accent-fg)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="active-mode-pill"
                transition={springs.snappy}
                className="absolute inset-0 rounded-xl bg-[var(--accent)]"
              />
            )}
            <Icon className="relative z-10 h-4 w-4 shrink-0" />
            <span className="relative z-10">{tab.label}</span>
            {tab.id === 'gallery' && batchCount > 0 && (
              <span
                className={`font-mono-nums relative z-10 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  active
                    ? 'bg-black/20 text-[var(--accent-fg)]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                {batchCount}
              </span>
            )}
            {showDot && (
              <span
                aria-label="Foto siap dikirim"
                className="relative z-10 h-2 w-2 rounded-full bg-[var(--accent)]"
              />
            )}
          </button>
        )
      })}
    </nav>
  )
}
