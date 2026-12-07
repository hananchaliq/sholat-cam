import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertCircle,
  Camera,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  SwitchCamera,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { LocationInfo, ProcessedPhoto } from '../types/ibadah'
import {
  getCurrentCoordinates,
  latLngToTile,
  reverseGeocode,
} from '../lib/locationService'
import { formatWatermarkTimestamp } from '../lib/prayerDetector'
import { renderPhotoWithWatermark } from '../lib/watermarkRenderer'
import { compressCanvasToMaxBytes } from '../lib/imageCompressor'
import { motionTokens, springs } from '../lib/motionTokens'

interface CameraViewfinderProps {
  note: string
  onCaptured: (photo: ProcessedPhoto) => void
  onSwitchToGallery: () => void
}

const ZOOM_PRESETS = [0.5, 1, 1.5, 2, 3] as const
const ASPECT_OPTIONS = ['1:1', '3:4', '9:16'] as const
type AspectRatioOption = (typeof ASPECT_OPTIONS)[number]
const ASPECT_STORAGE_KEY = 'sholatcam_aspect_ratio_v1'

function loadSavedAspectRatio(): AspectRatioOption {
  try {
    const saved = localStorage.getItem(ASPECT_STORAGE_KEY) as AspectRatioOption | null
    if (saved && ASPECT_OPTIONS.includes(saved)) return saved
    return '1:1'
  } catch {
    return '1:1'
  }
}

export function CameraViewfinder({
  note,
  onCaptured,
  onSwitchToGallery,
}: CameraViewfinderProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isStarting, setIsStarting] = useState(true)
  const [isCapturing, setIsCapturing] = useState(false)
  const [flashVisible, setFlashVisible] = useState(false)

  const [zoom, setZoom] = useState(1)
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(() =>
    loadSavedAspectRatio()
  )
  const [hardwareZoomMax, setHardwareZoomMax] = useState<number | null>(null)
  const [hardwareZoomMin, setHardwareZoomMin] = useState<number>(1)
  const ultraWideIdRef = useRef<string | null>(null)
  const mainBackIdRef = useRef<string | null>(null)
  const [hasUltraWide, setHasUltraWide] = useState(false)
  const pinchStartDistRef = useRef<number | null>(null)
  const pinchStartZoomRef = useRef<number>(1)

  const [location, setLocation] = useState<LocationInfo | null>(null)
  const [locAccuracy, setLocAccuracy] = useState<number | null>(null)
  const [locLoading, setLocLoading] = useState(false)
  const [locError, setLocError] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const fetchLocation = useCallback(async () => {
    setLocLoading(true)
    setLocError(null)
    try {
      const coords = await getCurrentCoordinates()
      setLocAccuracy(coords.accuracy ?? null)
      const info = await reverseGeocode(coords.latitude, coords.longitude)
      setLocation(info)
    } catch (err) {
      setLocError(
        err instanceof Error ? err.message : 'Gagal mengambil lokasi GPS'
      )
    } finally {
      setLocLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchLocation()
  }, [fetchLocation])

  const wantUltraWide = facingMode === 'environment' && zoom < 1 && hasUltraWide
  const cameraSessionRef = useRef(0)

  const startCamera = useCallback(async () => {
    const sessionId = ++cameraSessionRef.current
    setIsStarting(true)
    setCameraError(null)
    setHardwareZoomMax(null)

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Kamera tidak didukung di browser ini. Gunakan tab Galeri.')
      setIsStarting(false)
      return
    }

    try {
      const preferredDeviceId = wantUltraWide
        ? ultraWideIdRef.current
        : facingMode === 'environment'
          ? mainBackIdRef.current
          : null

      const videoConstraints: MediaTrackConstraints = preferredDeviceId
        ? {
            deviceId: { exact: preferredDeviceId },
            width: { ideal: 1440 },
            height: { ideal: 1920 },
          }
        : {
            facingMode: { ideal: facingMode },
            width: { ideal: 1440 },
            height: { ideal: 1920 },
          }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })

      // Guard against unmount or superseded camera start while getUserMedia was pending
      if (cameraSessionRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = stream

      if (navigator.mediaDevices.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const vids = devices.filter((d) => d.kind === 'videoinput')
            const uw = vids.find((d) => /ultra\s*wide|0\.5/i.test(d.label))
            const main = vids.find(
              (d) =>
                /back/i.test(d.label) &&
                !/ultra\s*wide|telephoto|0\.5/i.test(d.label)
            )
            if (uw?.deviceId) {
              ultraWideIdRef.current = uw.deviceId
              setHasUltraWide(true)
            }
            if (main?.deviceId) {
              mainBackIdRef.current = main.deviceId
            }
          })
          .catch(() => {})
      }

      const videoTrack = stream.getVideoTracks()[0]
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
          zoom?: { min: number; max: number }
        }
        if (caps.zoom && caps.zoom.max > 1) {
          setHardwareZoomMax(Math.min(4, caps.zoom.max))
          setHardwareZoomMin(caps.zoom.min ?? 1)
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
    } catch (err) {
      if (cameraSessionRef.current !== sessionId) return
      const msg =
        err instanceof Error
          ? err.message
          : 'Izin kamera ditolak atau sedang digunakan aplikasi lain'
      setCameraError(msg)
    } finally {
      if (cameraSessionRef.current === sessionId) {
        setIsStarting(false)
      }
    }
  }, [facingMode, wantUltraWide])

  useEffect(() => {
    void startCamera()
    return () => {
      cameraSessionRef.current += 1
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [startCamera])

  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !hardwareZoomMax) return
    const clamped = Math.max(hardwareZoomMin, Math.min(zoom, hardwareZoomMax))
    track
      .applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      })
      .catch(() => {})
  }, [zoom, hardwareZoomMax, hardwareZoomMin])

  const digitalPreviewScale = hardwareZoomMax ? 1 : Math.max(1, zoom)

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      pinchStartDistRef.current = Math.hypot(dx, dy)
      pinchStartZoomRef.current = zoom
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      const ratio = dist / pinchStartDistRef.current
      const nextZoom = Math.min(
        4,
        Math.max(0.5, Number((pinchStartZoomRef.current * ratio).toFixed(2)))
      )
      setZoom(nextZoom)
    }
  }

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null
  }

  const handleSelectAspect = (opt: AspectRatioOption) => {
    setAspectRatio(opt)
    try {
      localStorage.setItem(ASPECT_STORAGE_KEY, opt)
    } catch {
      // ignore storage errors
    }
  }

  const handleCapture = async () => {
    const video = videoRef.current
    if (!video || isCapturing || video.readyState < 2) return

    setIsCapturing(true)
    setFlashVisible(true)
    window.setTimeout(() => setFlashVisible(false), 180)

    try {
      const capturedAt = new Date()
      const watermarkedCanvas = await renderPhotoWithWatermark(video, {
        location,
        capturedAt,
        note: note || 'Captured by GPS Map Hanan',
        zoomFactor: digitalPreviewScale,
        aspectRatio,
      })
      const compressed = await compressCanvasToMaxBytes(watermarkedCanvas)

      onCaptured({
        ...compressed,
        fileName: `sholat_${capturedAt.getTime()}.jpg`,
        capturedAt,
        source: 'camera',
        location,
        hasWatermark: true,
      })
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal memproses foto kamera'
      )
    } finally {
      setIsCapturing(false)
    }
  }

  const aspectClass =
    aspectRatio === '1:1'
      ? 'aspect-square max-w-[min(100%,68dvh)]'
      : aspectRatio === '9:16'
        ? 'aspect-[9/16] max-w-[min(100%,calc(70dvh*9/16))]'
        : 'aspect-[3/4] max-w-[min(100%,calc(68dvh*3/4))]'

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start lg:gap-6">
      {/* Left: Live Viewfinder Frame */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`relative mx-auto ${aspectClass} w-full touch-none overflow-hidden rounded-[26px] border border-[var(--border-subtle)] bg-[#090C12] shadow-xl transition-[aspect-ratio] duration-200`}
      >
        {!cameraError ? (
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            style={{
              transform: `scale(${digitalPreviewScale})`,
              transition: 'transform 160ms ease-out',
            }}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 p-6 text-center">
            <AlertCircle className="h-9 w-9 text-amber-400" />
            <div className="space-y-1">
              <p className="font-display text-base font-bold tracking-[-0.015em] text-white">Kamera belum aktif</p>
              <p className="max-w-xs text-xs text-slate-300">{cameraError}</p>
            </div>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={onSwitchToGallery}
                className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Pilih dari Galeri
              </button>
            </div>
          </div>
        )}

        {/* Top HUD inside viewfinder */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void fetchLocation()}
            className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/75"
          >
            <MapPin
              className={`h-3.5 w-3.5 ${
                location
                  ? 'text-emerald-400'
                  : locError
                    ? 'text-amber-400'
                    : 'text-slate-300'
              }`}
            />
            <span>
              {locLoading
                ? 'Mengunci GPS...'
                : location
                  ? locAccuracy !== null
                    ? `GPS ±${locAccuracy}m`
                    : 'GPS Aktif'
                  : 'Refresh GPS'}
            </span>
          </button>

          <button
            type="button"
            aria-label="Ganti kamera depan/belakang"
            onClick={() => {
              setZoom(1)
              setFacingMode((prev) =>
                prev === 'environment' ? 'user' : 'environment'
              )
            }}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/75"
          >
            <SwitchCamera className="h-4 w-4" />
          </button>
        </div>

        {/* Aspect Ratio Floating Pill (Mobile overlay) */}
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center lg:hidden">
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-white/15 bg-black/60 p-1 backdrop-blur-md">
            {ASPECT_OPTIONS.map((opt) => {
              const active = aspectRatio === opt
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectAspect(opt)}
                  className={`font-mono-nums relative min-h-[26px] cursor-pointer rounded-full px-2.5 text-[10px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                    active ? 'text-[var(--accent-fg)]' : 'text-white/80 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="cam-aspect-mobile"
                      transition={springs.snappy}
                      className="absolute inset-0 rounded-full bg-[var(--accent)]"
                    />
                  )}
                  <span className="relative z-10">{opt}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Zoom Quick Pills inside viewfinder */}
        {!cameraError && (
          <div className="absolute inset-x-0 bottom-[126px] flex justify-center">
            <div className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/65 p-1 backdrop-blur-md">
              {ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoom - preset) < 0.1
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setZoom(preset)}
                    className={`font-mono-nums relative min-h-[28px] min-w-[38px] cursor-pointer rounded-full px-2 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                      active ? 'text-[var(--accent-fg)]' : 'text-white/85 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="cam-zoom-pill"
                        transition={springs.snappy}
                        className="absolute inset-0 rounded-full bg-[var(--accent)]"
                      />
                    )}
                    <span className="relative z-10">{preset}x</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Live GPS Map Camera Clear Liquid Glass Preview */}
        {!cameraError && (
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-col items-end gap-1.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-tight text-white backdrop-blur-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(24,28,32,0.72) 0%, rgba(18,22,26,0.62) 100%)',
                border: '1px solid rgba(255,255,255,0.4)',
                boxShadow:
                  'inset 0 1px 0 rgba(255,255,255,0.45), 0 4px 14px rgba(0,0,0,0.35)',
                textShadow: '0 1px 2px rgba(0,0,0,0.75)',
              }}
            >
              GPS Map Hanan
            </span>

            <div
              className="flex w-full items-stretch gap-2.5 rounded-2xl p-2 text-left backdrop-blur-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(28,32,36,0.72) 0%, rgba(20,24,28,0.64) 50%, rgba(28,32,36,0.70) 100%)',
                border: '1px solid rgba(255,255,255,0.38)',
                boxShadow:
                  'inset 0 1px 0 rgba(255,255,255,0.5), inset 1px 0 0 rgba(255,255,255,0.25), inset 0 -1px 0 rgba(255,255,255,0.12), 0 10px 28px rgba(0,0,0,0.4)',
              }}
            >
              <div className="relative flex w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/45 bg-[#141A26] shadow-inner">
                {location ? (
                  (() => {
                    const tile = latLngToTile(
                      location.latitude,
                      location.longitude,
                      16
                    )
                    return (
                      <>
                        <img
                          src={`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tile.zoom}/${tile.y}/${tile.x}`}
                          alt="Peta lokasi"
                          className="h-full w-full object-cover"
                          style={{
                            transform: `scale(1.6) translate(${(0.5 - tile.offsetX) * 62}%, ${(0.5 - tile.offsetY) * 62}%)`,
                          }}
                        />
                        <MapPin className="absolute left-1/2 top-1/2 z-10 h-5 w-5 -translate-x-1/2 -translate-y-full fill-red-500 text-white drop-shadow" />
                      </>
                    )
                  })()
                ) : (
                  <>
                    <div
                      className="absolute inset-0 opacity-30"
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
                        backgroundSize: '14px 14px',
                      }}
                    />
                    <MapPin className="relative z-10 h-5 w-5 fill-red-500 text-white drop-shadow" />
                  </>
                )}
              </div>

              <div
                className="min-w-0 flex-1 space-y-0.5 text-[10px] leading-tight text-white"
                style={{ textShadow: '0 1px 3px rgba(0,0,0,0.75)' }}
              >
                <p className="truncate text-[11px] font-bold text-white">
                  {location?.regionTitle || 'Menunggu lokasi GPS...'}
                </p>
                <p className="line-clamp-2 text-[9.5px] text-white/95">
                  {location?.fullAddress ||
                    locError ||
                    'Aktifkan izin lokasi untuk alamat lengkap'}
                </p>
                <p className="font-mono-nums text-[9.5px] text-white/95">
                  {location
                    ? `Lat ${location.latitude.toFixed(6)}, Long ${location.longitude.toFixed(6)}`
                    : 'Lat -, Long -'}
                </p>
                <p className="font-mono-nums text-[9.5px] text-white/95">
                  {formatWatermarkTimestamp(now)}
                </p>
                <p className="truncate text-[9.5px] text-white/90">
                  Note : {note || 'Captured by GPS Map Hanan'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Shutter Flash */}
        <AnimatePresence>
          {flashVisible && (
            <motion.div
              key="shutter-flash"
              initial={{ opacity: 0.88 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: motionTokens.duration.fast }}
              className="pointer-events-none absolute inset-0 bg-white"
            />
          )}
        </AnimatePresence>
      </div>

      {/* Right Column (Desktop) / Bottom Stack (Mobile): Hardware Controls */}
      <div className="flex flex-col gap-3">
        {/* Desktop Aspect Ratio & Telemetry Card */}
        <div className="ios-group hidden flex-col gap-3 p-4 lg:flex">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              Rasio Frame
            </span>
            <span className="font-mono-nums rounded-full bg-[var(--bg-fill)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)]">
              Auto ≤ 1 MB
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-app)] p-1">
            {ASPECT_OPTIONS.map((opt) => {
              const active = aspectRatio === opt
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectAspect(opt)}
                  className={`font-mono-nums relative min-h-[36px] cursor-pointer rounded-lg text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                    active
                      ? 'text-[var(--accent-fg)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="cam-aspect-desktop"
                      transition={springs.snappy}
                      className="absolute inset-0 rounded-lg bg-[var(--accent)]"
                    />
                  )}
                  <span className="relative z-10">{opt}</span>
                </button>
              )
            })}
          </div>
          <div className="space-y-1 border-t border-[var(--border-subtle)] pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Koordinat GPS</span>
              <span className="font-mono-nums font-medium text-[var(--text-primary)]">
                {location
                  ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`
                  : 'Menunggu...'}
              </span>
            </div>
            <p className="line-clamp-2 text-[11px] text-[var(--text-muted)]">
              {location?.fullAddress || locError || 'Mengunci lokasi perangkat...'}
            </p>
          </div>
        </div>

        {/* Fine Zoom Slider */}
        {!cameraError && (
          <div className="surface-card flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() =>
                setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(1))))
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <input
              type="range"
              aria-label="Atur zoom kamera"
              min={0.5}
              max={4}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
            />
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() =>
                setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="font-mono-nums w-11 text-right text-xs font-bold text-[var(--text-primary)]">
              {zoom.toFixed(1)}x
            </span>
          </div>
        )}

        {/* Shutter & Controls Dock (Authentic iOS Double-Ring Shutter) */}
        <div className="ios-group flex items-center justify-between px-5 py-4">
          <motion.button
            type="button"
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
            onClick={onSwitchToGallery}
            className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--bg-fill)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)]"
          >
            <ImageIcon aria-hidden="true" className="h-4 w-4 text-[var(--accent)]" />
            <span>Galeri</span>
          </motion.button>

          <motion.button
            type="button"
            aria-label="Ambil foto sholat"
            disabled={Boolean(cameraError) || isStarting || isCapturing}
            onClick={() => void handleCapture()}
            whileTap={{ scale: 0.92 }}
            transition={springs.snappy}
            className="group relative flex h-[72px] w-[72px] cursor-pointer items-center justify-center rounded-full border-[3.5px] border-[var(--accent)] p-[4px] shadow-lg transition-opacity disabled:opacity-40"
          >
            <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] transition-transform duration-150 group-active:scale-90">
              {isCapturing ? (
                <RefreshCw className="h-6 w-6 animate-spin" />
              ) : (
                <Camera className="h-6 w-6" />
              )}
            </span>
          </motion.button>

          <div className="w-[88px] text-right">
            <span className="font-mono-nums text-xs font-bold text-[var(--text-primary)]">
              {now.toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <p className="text-[10.5px] font-medium text-[var(--text-muted)]">
              Auto ≤ 1 MB
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
