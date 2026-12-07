import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Delete, ShieldCheck } from 'lucide-react'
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
            window.setTimeout(onUnlock, 110)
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
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={springs.smooth}
      className="safe-top safe-bottom relative flex min-h-dvh w-full items-center justify-center bg-[var(--bg-app)] px-5 py-8"
    >
      <div className="ios-group relative flex w-full max-w-[368px] flex-col items-center gap-7 rounded-[30px] px-6 py-8">
        <div className="flex flex-col items-center gap-3.5 text-center">
          <SholatCamLogo size={60} animate={false} />
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)]">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Akses Jurnal Pribadi</span>
            </div>
            <h1 className="font-display text-[21px] font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Masukkan PIN SholatCam
            </h1>
            <p
              className={`text-xs transition-colors duration-150 ${
                errorShake
                  ? 'font-semibold text-[var(--danger)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {errorShake
                ? 'PIN tidak cocok, silakan coba lagi.'
                : 'Ketuk atau ketik 5 digit PIN untuk membuka'}
            </p>
          </div>
        </div>

        {/* 5 PIN Dots */}
        <motion.div
          animate={errorShake ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
          transition={{ duration: 0.4 }}
          className="flex items-center gap-4"
        >
          {Array.from({ length: expectedPin.length }).map((_, i) => {
            const filled = i < pin.length
            return (
              <motion.span
                key={i}
                animate={{
                  scale: filled ? 1.18 : 1,
                  backgroundColor: errorShake
                    ? 'var(--danger)'
                    : filled
                      ? 'var(--accent)'
                      : 'transparent',
                  borderColor: errorShake
                    ? 'var(--danger)'
                    : filled
                      ? 'var(--accent)'
                      : 'var(--border-strong)',
                }}
                transition={springs.snappy}
                className="h-3.5 w-3.5 rounded-full border-2"
              />
            )
          })}
        </motion.div>

        {/* Sculpted iOS Numeric Keypad */}
        <div className="grid w-full max-w-[264px] grid-cols-3 gap-3">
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
                  className="flex h-[62px] cursor-pointer items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <Delete aria-hidden="true" className="h-5 w-5" />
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
                className="font-mono-nums flex h-[62px] cursor-pointer items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[22px] font-bold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-ring)] hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                {key}
              </motion.button>
            )
          })}
        </div>
      </div>
    </motion.div>
  )
}
