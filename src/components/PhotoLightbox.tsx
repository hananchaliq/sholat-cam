import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { springs } from '../lib/motionTokens'

interface PhotoLightboxProps {
  src: string | null
  caption?: string
  onClose: () => void
}

export function PhotoLightbox({ src, caption, onClose }: PhotoLightboxProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!src) return
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'Tab') {
        e.preventDefault()
        closeBtnRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKey)
      previousFocus?.focus?.()
    }
  }, [src, onClose])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {src && (
        <motion.div
          key="lightbox-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={caption || 'Pratinjau Foto'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div className="mb-3 flex w-full max-w-2xl items-center justify-between gap-3">
            <p className="truncate text-xs font-medium text-white/90">
              {caption || 'Pratinjau Foto'}
            </p>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label="Tutup pratinjau foto"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <motion.img
            src={src}
            alt={caption || 'Foto dokumentasi sholat'}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={springs.smooth}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
