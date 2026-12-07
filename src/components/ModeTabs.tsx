import { CalendarCheck2, Camera, Images, Send } from 'lucide-react'
import { motion } from 'motion/react'
import { motionTokens, springs } from '../lib/motionTokens'

export type AppMode = 'schedule' | 'camera' | 'gallery' | 'submit'

interface ModeTabsProps {
  mode: AppMode
  onChange: (mode: AppMode) => void
  hasPhoto: boolean
  batchCount?: number
  variant?: 'mobile' | 'desktop'
}

const TABS: Array<{
  id: AppMode
  label: string
  icon: typeof Camera
}> = [
  { id: 'schedule', label: 'Jadwal', icon: CalendarCheck2 },
  { id: 'camera', label: 'Kamera', icon: Camera },
  { id: 'gallery', label: 'Galeri', icon: Images },
  { id: 'submit', label: 'Kirim', icon: Send },
]

export function ModeTabs({
  mode,
  onChange,
  hasPhoto,
  batchCount = 0,
  variant = 'mobile',
}: ModeTabsProps) {
  if (variant === 'desktop') {
    return (
      <nav
        aria-label="Navigasi utama"
        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-fill)] p-1"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = mode === tab.id
          const showDot = tab.id === 'submit' && hasPhoto && !active

          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: motionTokens.scale.subtlePress }}
              transition={springs.snappy}
              onClick={() => onChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] font-semibold tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                active
                  ? 'text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="desktop-top-pill"
                  transition={springs.snappy}
                  className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                />
              )}

              <Icon
                aria-hidden="true"
                className="relative z-10 h-[15px] w-[15px] shrink-0"
              />
              <span className="relative z-10 whitespace-nowrap">{tab.label}</span>

              {tab.id === 'gallery' && batchCount > 0 && (
                <span
                  className={`font-mono-nums relative z-10 rounded-full px-1.5 py-[1px] text-[10px] font-bold leading-tight ${
                    active
                      ? 'bg-black/20 text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  {batchCount > 99 ? '99+' : batchCount}
                </span>
              )}

              {showDot && (
                <>
                  <span
                    aria-hidden="true"
                    className="relative z-10 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                  />
                  <span className="sr-only">Foto siap dikirim</span>
                </>
              )}
            </motion.button>
          )
        })}
      </nav>
    )
  }

  return (
    <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pt-2 lg:hidden">
      {/* iOS 26 Floating Liquid Glass Capsule Dock */}
      <nav
        aria-label="Navigasi utama"
        className="ios-liquid-glass pointer-events-auto mx-auto grid max-w-[388px] grid-cols-4 gap-1 rounded-full p-1.5"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = mode === tab.id
          const showDot = tab.id === 'submit' && hasPhoto && !active

          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => onChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[50px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[10.5px] font-semibold tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                active
                  ? 'text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="ios-tab-lens"
                  transition={springs.snappy}
                  className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-sm"
                />
              )}

              <div className="relative z-10 flex items-center justify-center">
                <Icon aria-hidden="true" className="h-[19px] w-[19px] shrink-0" />
                {tab.id === 'gallery' && batchCount > 0 && (
                  <span
                    className={`font-mono-nums absolute -right-3.5 -top-1.5 rounded-full px-1.5 py-[1px] text-[9px] font-bold leading-none ${
                      active
                        ? 'bg-black/25 text-[var(--accent-fg)]'
                        : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    }`}
                  >
                    {batchCount > 99 ? '99+' : batchCount}
                  </span>
                )}
                {showDot && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-surface)]"
                    />
                    <span className="sr-only">Foto siap dikirim</span>
                  </>
                )}
              </div>

              <span className="relative z-10 leading-none">{tab.label}</span>
            </motion.button>
          )
        })}
      </nav>
    </div>
  )
}
