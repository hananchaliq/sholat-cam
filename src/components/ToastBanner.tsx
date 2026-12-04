import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { springs } from '../lib/motionTokens'

export interface ToastMessage {
  id: number
  type: 'success' | 'error' | 'info'
  text: string
}

interface ToastBannerProps {
  toast: ToastMessage | null
  onDismiss: () => void
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4 lg:top-5"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={springs.snappy}
            className={`surface-glass pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
              toast.type === 'success'
                ? 'border-[var(--accent-ring)] text-[var(--accent-strong)]'
                : toast.type === 'error'
                  ? 'border-[var(--danger-border)] text-[var(--danger)]'
                  : 'text-[var(--text-primary)]'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            )}
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={onDismiss}
              className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
