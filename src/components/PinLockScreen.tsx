import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Delete } from 'lucide-react'
import { SholatCamLogo } from './SholatCamLogo'
import { motionTokens, springs } from '../lib/motionTokens'

interface PinLockScreenProps {
  expectedPin: string
  onUnlock: () => void
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const

export function PinLockScreen({ expectedPin, onUnlock }: PinLockScreenProps) {
  const [pin, setPin] = useState('')
  const [errorShake, setErrorShake] = useState(false)

  const handleDigit = useCallback(
    (digit: string) => {
      if (errorShake) return
      setPin((prev) => {
        if (prev.length >= expectedPin.length) return prev
        const next = prev + digit
        if (next.length === expectedPin.length) {
          if (next === expectedPin) {
            window.setTimeout(onUnlock, 120)
          } else {
            setErrorShake(true)
            window.setTimeout(() => {
              setErrorShake(false)
              setPin('')
            }, 520)
          }
        }
        return next
      })
    },
    [errorShake, expectedPin, onUnlock]
  )

  const handleBackspace = useCallback(() => {
    setPin((prev) => prev.slice(0, -1))
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key)
      } else if (e.key === 'Backspace') {
        handleBackspace()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleDigit, handleBackspace])

  return (
    <motion.div
      key="pin-lock-screen"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={springs.smooth}
      className="safe-top safe-bottom mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center gap-7 px-6 py-8"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <SholatCamLogo size={64} animate={false} />
        <div className="space-y-1">
          <h1 className="text-base font-bold text-[var(--text-primary)]">
            Masukkan PIN Akses
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {errorShake ? 'PIN salah, coba lagi.' : 'Masukkan 5 digit PIN untuk membuka SholatCam'}
          </p>
        </div>
      </div>

      {/* 5 PIN Dots */}
      <motion.div
        animate={errorShake ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.4 }}
        className="flex items-center gap-3.5"
      >
        {Array.from({ length: expectedPin.length }).map((_, i) => {
          const filled = i < pin.length
          return (
            <motion.span
              key={i}
              animate={{
                scale: filled ? 1.15 : 1,
                backgroundColor: errorShake
                  ? '#EF4444'
                  : filled
                    ? 'var(--accent)'
                    : 'transparent',
              }}
              transition={springs.snappy}
              className="h-3.5 w-3.5 rounded-full border-2 border-[var(--accent)]"
            />
          )
        })}
      </motion.div>

      {/* Numeric Keypad */}
      <div className="grid w-full max-w-[260px] grid-cols-3 gap-3">
        {KEYPAD.map((key, idx) => {
          if (key === '') {
            return <div key={`empty-${idx}`} />
          }
          if (key === 'del') {
            return (
              <motion.button
                key="del"
                type="button"
                aria-label="Hapus digit"
                whileTap={{ scale: motionTokens.scale.press }}
                transition={springs.snappy}
                onClick={handleBackspace}
                className="flex h-16 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Delete className="h-5 w-5" />
              </motion.button>
            )
          }
          return (
            <motion.button
              key={key}
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => handleDigit(key)}
              className="font-mono-nums flex h-16 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/50"
            >
              {key}
            </motion.button>
          )
        })}
      </div>
    </motion.div>
  )
}
