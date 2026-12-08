import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import type { PrayerType } from '../types/ibadah'
import { motionTokens, springs } from '../lib/motionTokens'

export interface DeleteDocsTarget {
  tanggal: string
  readableDate: string
  prayer: PrayerType
  label: string
  tabName: string
  waktu: string
}

interface DeleteDocsModalProps {
  target: DeleteDocsTarget | null
  deleting: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}

export function DeleteDocsModal({
  target,
  deleting,
  error,
  onCancel,
  onConfirm,
}: DeleteDocsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null)
  const onCancelRef = useRef(onCancel)
  const deletingRef = useRef(deleting)

  useEffect(() => {
    onCancelRef.current = onCancel
    deletingRef.current = deleting
  })

  const isOpen = Boolean(target)

  useEffect(() => {
    if (!isOpen) return
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => cancelBtnRef.current?.focus(), 0)

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingRef.current) {
        onCancelRef.current()
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        )
        if (focusables.length === 0) {
          e.preventDefault()
          dialogRef.current.focus()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKey)
      previousFocus?.focus?.()
    }
  }, [isOpen])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {target && (
        <motion.div
          key="delete-docs-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.duration.fast }}
          onClick={() => {
            if (!deleting) onCancel()
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-docs-title"
            aria-describedby="delete-docs-desc"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={springs.snappy}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] overflow-hidden rounded-[26px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]">
                <Trash2 aria-hidden="true" className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="delete-docs-title"
                  className="font-display text-[18px] font-bold leading-snug tracking-[-0.02em] text-[var(--text-primary)]"
                >
                  Hapus dari Google Docs?
                </h2>
                <p
                  id="delete-docs-desc"
                  className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]"
                >
                  Baris dan fotonya akan dihapus permanen. Nomor urut (1, 2, 3...)
                  serta lebar kolom tabel akan dirapikan otomatis.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Ibadah</span>
                <span className="font-display font-bold text-[var(--text-primary)]">
                  {target.label}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Tab Google Docs</span>
                <span className="font-mono-nums rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                  {target.tabName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Tanggal &amp; Jam</span>
                <span className="font-mono-nums text-right font-semibold text-[var(--text-primary)]">
                  {target.readableDate}
                  {target.waktu && target.waktu !== '--:--'
                    ? ` · ${target.waktu}`
                    : ''}
                </span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2.5 text-xs font-medium text-[var(--danger)]"
              >
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={deleting}
                onClick={onCancel}
                className="min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-fill)] px-4 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
              >
                Batal
              </button>
              <motion.button
                type="button"
                disabled={deleting}
                whileTap={{ scale: motionTokens.scale.press }}
                transition={springs.snappy}
                onClick={onConfirm}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--danger-border)] bg-[#dc2626] px-4 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dc2626] disabled:opacity-60"
              >
                {deleting ? (
                  <>
                    <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Hapus Permanen</span>
                  </>
                )}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
