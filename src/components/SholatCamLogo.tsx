import { motion } from 'motion/react'
import { springs } from '../lib/motionTokens'

interface SholatCamLogoProps {
  size?: number
  animate?: boolean
  className?: string
}

/**
 * Theme-adaptive minimalist camera & crescent aperture mark.
 * Uses CSS tokens so the mark obeys each theme's 60-30-10 color palette seamlessly.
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
      {/* Squircle 30% container */}
      <motion.rect
        x="4"
        y="4"
        width="112"
        height="112"
        rx="28"
        fill="var(--bg-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="2"
        initial={animate ? { scale: 0.86, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={springs.smooth}
      />

      {/* Camera shutter crown (10% accent) */}
      <motion.rect
        x="44"
        y="28"
        width="32"
        height="11"
        rx="5.5"
        fill="var(--accent)"
        initial={animate ? { y: 6, opacity: 0 } : false}
        animate={{ y: 0, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.12 }}
      />

      {/* Sculpted camera silhouette */}
      <motion.rect
        x="24"
        y="36"
        width="72"
        height="52"
        rx="14"
        fill="var(--text-primary)"
        initial={animate ? { scale: 0.88, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.16 }}
      />

      {/* Lens housing */}
      <motion.circle
        cx="60"
        cy="62"
        r="17"
        fill="var(--bg-app)"
        initial={animate ? { scale: 0.4, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.24 }}
      />

      {/* Inner metallic aperture ring */}
      <motion.circle
        cx="60"
        cy="62"
        r="10.5"
        stroke="var(--accent)"
        strokeWidth="2.75"
        initial={animate ? { scale: 0.5, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.3 }}
      />

      {/* Aperture focal point */}
      <motion.circle
        cx="60"
        cy="62"
        r="4"
        fill="var(--accent)"
        initial={animate ? { scale: 0 } : false}
        animate={{ scale: 1 }}
        transition={{ ...springs.snappy, delay: 0.36 }}
      />

      {/* Top-right viewfinder beacon */}
      <motion.circle
        cx="83"
        cy="47"
        r="3.2"
        fill="var(--accent)"
        initial={animate ? { scale: 0, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...springs.snappy, delay: 0.4 }}
      />
    </svg>
  )
}
