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
  hint: string
  icon: typeof Camera
}> = [
  { id: 'schedule', label: 'Jadwal', hint: '8 Tab & Countdown', icon: CalendarCheck2 },
  { id: 'camera', label: 'Kamera', hint: 'GPS Map Watermark', icon: Camera },
  { id: 'gallery', label: 'Galeri', hint: 'Import & AI Urut', icon: Images },
  { id: 'submit', label: 'Kirim', hint: 'Upload ke Docs', icon: Send },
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
      <nav aria-label="Navigasi utama" className="flex flex-col gap-1">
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
              className={`group relative flex min-h-[46px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                active
                  ? 'text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-fill)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="macos-sidebar-pill"
                  transition={springs.snappy}
                  className="absolute inset-0 rounded-xl bg-[var(--accent)] shadow-xs"
                />
              )}

              <Icon
                aria-hidden="true"
                className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                  active
                    ? 'text-[var(--accent-fg)]'
                    : 'text-[var(--accent)]'
                }`}
              />

              <div className="relative z-10 min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold leading-tight tracking-[-0.01em]">
                  {tab.label}
                </div>
                <div
                  className={`truncate text-[11px] leading-tight ${
                    active ? 'text-[var(--accent-fg)]/95' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {tab.hint}
                </div>
              </div>

              {tab.id === 'gallery' && batchCount > 0 && (
                <span
                  className={`font-mono-nums relative z-10 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                    active
                      ? 'bg-black/20 text-[var(--accent-fg)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  {batchCount}
                </span>
              )}

              {showDot && (
                <>
                  <span
                    aria-hidden="true"
                    className="relative z-10 h-2 w-2 rounded-full bg-[var(--accent)]"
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
      {/* iOS 26 Floating Liquid Glass Capsule Tab Bar */}
      <nav
        aria-label="Navigasi utama"
        className="ios-liquid-glass pointer-events-auto mx-auto grid max-w-[380px] grid-cols-4 gap-1 rounded-full p-1.5"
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
