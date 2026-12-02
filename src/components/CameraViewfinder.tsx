import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Camera,
  MapPin,
  RefreshCw,
  SwitchCamera,
  Image as ImageIcon,
  AlertCircle,
} from 'lucide-react'
import type { LocationInfo, ProcessedPhoto } from '../types/ibadah'
import { getCurrentCoordinates, reverseGeocode } from '../lib/locationService'
import { formatWatermarkTimestamp } from '../lib/prayerDetector'
import { renderPhotoWithWatermark } from '../lib/watermarkRenderer'
import { compressCanvasToMaxBytes } from '../lib/imageCompressor'
import { motionTokens, springs } from '../lib/motionTokens'

interface CameraViewfinderProps {
  note: string
  onCaptured: (photo: ProcessedPhoto) => void
  onSwitchToGallery: () => void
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

  const [location, setLocation] = useState<LocationInfo | null>(null)
  const [locLoading, setLocLoading] = useState(false)
  const [locError, setLocError] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  // Live clock for GPS Map Camera overlay
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const fetchLocation = useCallback(async () => {
    setLocLoading(true)
    setLocError(null)
    try {
      const coords = await getCurrentCoordinates()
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

  const startCamera = useCallback(async () => {
    setIsStarting(true)
    setCameraError(null)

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
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1440 },
          height: { ideal: 1920 },
        },
        audio: false,
      })
      streamRef.current = stream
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
  }, [facingMode])

  useEffect(() => {
    void startCamera()
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [startCamera])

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
        note: note || 'Captured by GPS Map Camera',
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

  return (
    <div className="flex flex-col gap-3">
      {/* Viewfinder frame */}
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#070A09]">
        {!cameraError ? (
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircle className="h-9 w-9 text-amber-400" />
            <p className="text-sm font-medium text-[#F4F7F5]">
              Kamera belum aktif
            </p>
            <p className="max-w-xs text-xs text-[#9BA8A2]">{cameraError}</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="min-h-[40px] rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-[#F4F7F5] transition-colors hover:bg-white/10"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={onSwitchToGallery}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-semibold text-[#0B0F0E]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Pilih dari Galeri
              </button>
            </div>
          </div>
        )}

        {/* Top status bar inside viewfinder */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void fetchLocation()}
            className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-1.5 text-[11px] font-medium text-[#F4F7F5] backdrop-blur-md transition-colors hover:bg-black/75"
          >
            <MapPin
              className={`h-3.5 w-3.5 ${
                location
                  ? 'text-emerald-400'
                  : locError
                    ? 'text-amber-400'
                    : 'text-[#9BA8A2]'
              }`}
            />
            <span>
              {locLoading
                ? 'Mencari GPS...'
                : location
                  ? 'GPS Aktif'
                  : 'Refresh GPS'}
            </span>
          </button>

          <button
            type="button"
            aria-label="Ganti kamera depan/belakang"
            onClick={() =>
              setFacingMode((prev) =>
                prev === 'environment' ? 'user' : 'environment'
              )
            }
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-[#F4F7F5] backdrop-blur-md transition-colors hover:bg-black/75"
          >
            <SwitchCamera className="h-4 w-4" />
          </button>
        </div>

        {/* Live GPS Map Camera Watermark Preview (matches Image 2) */}
        {!cameraError && (
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-col items-end gap-1">
            <span className="rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold tracking-tight text-white">
              GPS Map Camera
            </span>

            <div className="flex w-full items-stretch gap-2 rounded-xl bg-black/70 p-2 text-left backdrop-blur-sm">
              {/* Mini map preview */}
              <div className="relative flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/25 bg-[#1C2822]">
                <div
                  className="absolute inset-0 opacity-30"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
                    backgroundSize: '14px 14px',
                  }}
                />
                <MapPin className="relative z-10 h-5 w-5 fill-red-500 text-white" />
              </div>

              {/* Metadata lines */}
              <div className="min-w-0 flex-1 space-y-0.5 text-[10px] leading-tight text-slate-200">
                <p className="truncate text-[11px] font-bold text-white">
                  {location?.regionTitle || 'Menunggu lokasi GPS...'} 🇮🇩
                </p>
                <p className="line-clamp-2 text-[9.5px] text-slate-300">
                  {location?.fullAddress ||
                    locError ||
                    'Aktifkan izin lokasi untuk alamat lengkap'}
                </p>
                <p className="font-mono-nums text-[9.5px] text-slate-200">
                  {location
                    ? `Lat ${location.latitude.toFixed(6)}, Long ${location.longitude.toFixed(6)}`
                    : 'Lat -, Long -'}
                </p>
                <p className="font-mono-nums text-[9.5px] text-slate-200">
                  {formatWatermarkTimestamp(now)}
                </p>
                <p className="truncate text-[9.5px] text-slate-300">
                  Note : {note || 'Captured by GPS Map Camera'}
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

      {/* Camera Controls */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#121816] px-4 py-3">
        <button
          type="button"
          onClick={onSwitchToGallery}
          className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-xs font-medium text-[#9BA8A2] transition-colors hover:bg-white/5 hover:text-[#F4F7F5]"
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
          className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-emerald-400/40 bg-emerald-400 text-[#0B0F0E] shadow-lg shadow-emerald-950/50 transition-opacity disabled:opacity-40"
        >
          {isCapturing ? (
            <RefreshCw className="h-6 w-6 animate-spin" />
          ) : (
            <Camera className="h-6 w-6" />
          )}
        </motion.button>

        <div className="w-[78px] text-right">
          <span className="font-mono-nums text-[11px] text-[#9BA8A2]">
            {now.toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <p className="text-[10px] text-emerald-400">Auto ≤ 1 MB</p>
        </div>
      </div>
    </div>
  )
}
