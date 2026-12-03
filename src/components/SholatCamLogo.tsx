import { motion } from 'motion/react'
import { springs } from '../lib/motionTokens'

interface SholatCamLogoProps {
  size?: number
  animate?: boolean
  className?: string
}

/**
 * Multi-element custom SVG camera logo (emerald green) with per-element Motion UI animation.
 */
export function SholatCamLogo({
  size = 64,
  animate = true,
  className = '',
}: SholatCamLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Logo SholatCam"
    >
      {/* Outer rounded frame */}
      <motion.rect
        x="6"
        y="6"
        width="108"
        height="108"
        rx="28"
        fill="#0B0F0E"
        stroke="#10B981"
        strokeWidth="3"
        initial={animate ? { scale: 0.85, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={springs.smooth}
      />

      {/* Camera body */}
      <motion.path
        d="M24 44C24 38.477 28.477 34 34 34H42L47 26H73L78 34H86C91.523 34 96 38.477 96 44V82C96 87.523 91.523 92 86 92H34C28.477 92 24 87.523 24 82V44Z"
        stroke="#F4F7F5"
        strokeWidth="4.5"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.65, ease: 'easeOut' }}
      />

      {/* Outer emerald lens ring */}
      <motion.circle
        cx="60"
        cy="63"
        r="19"
        stroke="#10B981"
        strokeWidth="4.5"
        initial={animate ? { scale: 0.4, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.2 }}
      />

      {/* Inner emerald aperture ring */}
      <motion.circle
        cx="60"
        cy="63"
        r="11"
        stroke="#34D399"
        strokeWidth="2.5"
        strokeDasharray="6 4"
        initial={animate ? { rotate: -90, opacity: 0 } : false}
        animate={{ rotate: 0, opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.3, ease: 'easeOut' }}
      />

      {/* Center lens core */}
      <motion.circle
        cx="60"
        cy="63"
        r="5"
        fill="#10B981"
        initial={animate ? { scale: 0 } : false}
        animate={{ scale: 1 }}
        transition={{ ...springs.snappy, delay: 0.38 }}
      />

      {/* Flash / GPS indicator dot */}
      <motion.circle
        cx="83"
        cy="45"
        r="3.5"
        fill="#34D399"
        initial={animate ? { scale: 0, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.45 }}
      />
    </svg>
  )
}
