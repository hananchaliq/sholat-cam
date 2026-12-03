import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Camera,
  MapPin,
  RefreshCw,
  SwitchCamera,
  Image as ImageIcon,
  AlertCircle,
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
  const [ultraWideId, setUltraWideId] = useState<string | null>(null)
  const [mainBackId, setMainBackId] = useState<string | null>(null)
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

  const wantUltraWide = facingMode === 'environment' && zoom < 1 && Boolean(ultraWideId)

  const startCamera = useCallback(async () => {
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
        ? ultraWideId
        : facingMode === 'environment'
          ? mainBackId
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
      streamRef.current = stream

      // Enumerate iPhone/Android back lenses (Ultra Wide 0.5x vs Main 1x)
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
            if (uw?.deviceId) setUltraWideId(uw.deviceId)
            if (main?.deviceId) setMainBackId(main.deviceId)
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
      const msg =
        err instanceof Error
          ? err.message
          : 'Izin kamera ditolak atau sedang digunakan aplikasi lain'
      setCameraError(msg)
    } finally {
      setIsStarting(false)
    }
  }, [facingMode, wantUltraWide, ultraWideId, mainBackId])

  useEffect(() => {
    void startCamera()
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [startCamera])

  // Apply hardware zoom if supported, otherwise digital CSS/canvas zoom handles it
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !hardwareZoomMax) return
    const clamped = Math.max(hardwareZoomMin, Math.min(zoom, hardwareZoomMax))
    track
      .applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      })
      .catch(() => {
        // Fallback to digital zoom transparently
      })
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
      const nextZoom = Math.min(4, Math.max(0.5, Number((pinchStartZoomRef.current * ratio).toFixed(2))))
      setZoom(nextZoom)
    }
  }

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null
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
      ? 'aspect-square'
      : aspectRatio === '9:16'
        ? 'aspect-[9/16]'
        : 'aspect-[3/4]'

  return (
    <div className="flex flex-col gap-3">
      {/* Viewfinder frame */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`relative ${aspectClass} w-full touch-none overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#070A09] transition-[aspect-ratio] duration-200`}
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
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircle className="h-9 w-9 text-amber-400" />
            <p className="text-sm font-medium text-white">
              Kamera belum aktif
            </p>
            <p className="max-w-xs text-xs text-slate-300">{cameraError}</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="min-h-[40px] rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={onSwitchToGallery}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Pilih dari Galeri
              </button>
            </div>
          </div>
        )}

        {/* Top-left web icon & Top-right sholat.naan.my.id badge */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img
              src="/icon-192.png"
              alt="SholatCam"
              className="h-9 w-9 rounded-xl border border-white/30 shadow-md"
            />
            <button
              type="button"
              onClick={() => void fetchLocation()}
              className="pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md transition-colors hover:bg-black/75"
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
          </div>

          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-white/35 bg-[#181C20]/70 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-md">
              sholat.naan.my.id
            </span>
            <button
              type="button"
              aria-label="Ganti kamera depan/belakang"
              onClick={() => {
                setZoom(1)
                setFacingMode((prev) =>
                  prev === 'environment' ? 'user' : 'environment'
                )
              }}
              className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/75"
            >
              <SwitchCamera className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Aspect ratio switcher pill */}
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/15 bg-black/60 p-0.5 backdrop-blur-md">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  setAspectRatio(opt)
                  try {
                    localStorage.setItem(ASPECT_STORAGE_KEY, opt)
                  } catch {
                    // ignore storage errors
                  }
                }}
                className={`font-mono-nums min-h-[26px] rounded-full px-2 text-[10px] font-semibold transition-colors ${
                  aspectRatio === opt
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Zoom Quick Pills */}
        {!cameraError && (
          <div className="absolute inset-x-0 bottom-[124px] flex justify-center">
            <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/65 p-1 backdrop-blur-md">
              {ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoom - preset) < 0.1
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setZoom(preset)}
                    className={`font-mono-nums min-h-[28px] min-w-[36px] rounded-full px-2 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    {preset}x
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
              <div className="relative flex w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/45 bg-[#1C2822] shadow-inner">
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
                  {location?.regionTitle || 'Menunggu lokasi GPS...'} 🇮🇩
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
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: motionTokens.duration.fast }}
              className="pointer-events-none absolute inset-0 bg-white"
            />
          )}
        </AnimatePresence>
      </div>

      {/* Fine Zoom Slider */}
      {!cameraError && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(1))))}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
            className="h-1.5 flex-1 accent-[var(--accent)]"
          />
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="font-mono-nums w-10 text-right text-xs font-semibold text-[var(--text-primary)]">
            {zoom.toFixed(1)}x
          </span>
        </div>
      )}

      {/* Camera Controls */}
      <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <button
          type="button"
          onClick={onSwitchToGallery}
          className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ImageIcon className="h-4 w-4" />
          <span>Galeri</span>
        </button>

        <motion.button
          type="button"
          aria-label="Ambil foto sholat"
          disabled={Boolean(cameraError) || isStarting || isCapturing}
          onClick={() => void handleCapture()}
          whileTap={{ scale: motionTokens.scale.press }}
          transition={springs.snappy}
          className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-[var(--accent)]/40 bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg transition-opacity disabled:opacity-40"
        >
          {isCapturing ? (
            <RefreshCw className="h-6 w-6 animate-spin" />
          ) : (
            <Camera className="h-6 w-6" />
          )}
        </motion.button>

        <div className="w-[78px] text-right">
          <span className="font-mono-nums text-[11px] text-[var(--text-muted)]">
            {now.toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <p className="text-[10px] font-medium text-[var(--accent)]">
            Auto ≤ 1 MB
          </p>
        </div>
      </div>
    </div>
  )
}
