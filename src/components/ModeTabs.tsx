import { Camera, Image as ImageIcon, Send } from 'lucide-react'
import { motion } from 'motion/react'
import { springs } from '../lib/motionTokens'

export type AppMode = 'camera' | 'gallery' | 'submit'

interface ModeTabsProps {
  mode: AppMode
  onChange: (mode: AppMode) => void
  hasPhoto: boolean
}

const TABS: Array<{ id: AppMode; label: string; icon: typeof Camera }> = [
  { id: 'camera', label: 'Kamera', icon: Camera },
  { id: 'gallery', label: 'Galeri', icon: ImageIcon },
  { id: 'submit', label: 'Kirim Form', icon: Send },
]

export function ModeTabs({ mode, onChange, hasPhoto }: ModeTabsProps) {
  return (
    <nav
      aria-label="Mode utama"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-[#121816] p-1"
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
            className={`relative flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
              active ? 'text-[#0B0F0E]' : 'text-[#9BA8A2] hover:text-[#F4F7F5]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="active-mode-pill"
                transition={springs.snappy}
                className="absolute inset-0 rounded-xl bg-emerald-400"
              />
            )}
            <Icon className="relative z-10 h-4 w-4 shrink-0" />
            <span className="relative z-10">{tab.label}</span>
            {showDot && (
              <span
                aria-label="Foto siap dikirim"
                className="relative z-10 h-2 w-2 rounded-full bg-emerald-400"
              />
            )}
          </button>
        )
      })}
    </nav>
  )
}
