import { motion } from 'motion/react'
import { springs } from '../lib/motionTokens'

interface SholatCamLogoProps {
  size?: number
  animate?: boolean
  className?: string
}

/**
 * Multi-element custom SVG camera logo matching the forest-emerald & off-white
 * layered squircle style, with per-element Motion UI animation.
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
      {/* Outer squircle container */}
      <motion.rect
        x="8"
        y="8"
        width="104"
        height="104"
        rx="28"
        fill="#1B4D38"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="2"
        initial={animate ? { scale: 0.84, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={springs.smooth}
      />

      {/* Top camera prism / shutter button */}
      <motion.rect
        x="45"
        y="30"
        width="30"
        height="11"
        rx="5"
        fill="#10B981"
        initial={animate ? { y: 6, opacity: 0 } : false}
        animate={{ y: 0, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.14 }}
      />

      {/* Off-white camera body */}
      <motion.rect
        x="26"
        y="37"
        width="68"
        height="48"
        rx="11"
        fill="#F1F5F9"
        initial={animate ? { scale: 0.85, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.18 }}
      />

      {/* Left emerald grip band */}
      <motion.path
        d="M26 48C26 41.9249 30.9249 37 37 37H41V85H37C30.9249 85 26 80.0751 26 74V48Z"
        fill="#059669"
        initial={animate ? { x: -8, opacity: 0 } : false}
        animate={{ x: 0, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.24 }}
      />

      {/* Outer dark-emerald lens ring */}
      <motion.circle
        cx="64"
        cy="61"
        r="15"
        fill="#064E3B"
        initial={animate ? { scale: 0.3, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.3 }}
      />

      {/* Inner slate lens ring */}
      <motion.circle
        cx="64"
        cy="61"
        r="9.5"
        stroke="#94A3B8"
        strokeWidth="2.5"
        initial={animate ? { scale: 0.5, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.36 }}
      />

      {/* Center emerald lens core */}
      <motion.circle
        cx="64"
        cy="61"
        r="4.5"
        fill="#10B981"
        initial={animate ? { scale: 0 } : false}
        animate={{ scale: 1 }}
        transition={{ ...springs.snappy, delay: 0.42 }}
      />

      {/* Top-right flash dot */}
      <motion.circle
        cx="84"
        cy="46"
        r="3"
        fill="#10B981"
        initial={animate ? { scale: 0, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.46 }}
      />
    </svg>
  )
}
