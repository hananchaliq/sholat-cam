import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ImagePlus, Clock, MapPin, Sparkles, AlertCircle } from 'lucide-react'
import type { LocationInfo, ProcessedPhoto } from '../types/ibadah'
import { readPhotoExif } from '../lib/exifReader'
import { reverseGeocode } from '../lib/locationService'
import {
  compressCanvasToMaxBytes,
  loadImageFromFile,
} from '../lib/imageCompressor'
import { renderPhotoWithWatermark } from '../lib/watermarkRenderer'
import { motionTokens, springs } from '../lib/motionTokens'

interface GalleryPickerProps {
  note: string
  onProcessed: (photo: ProcessedPhoto, exifInfo: { hasExifDate: boolean }) => void
}

export function GalleryPicker({ note, onProcessed }: GalleryPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [applyWatermark, setApplyWatermark] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setIsProcessing(true)
    setErrorMsg(null)

    try {
      const exif = await readPhotoExif(file)
      let location: LocationInfo | null = null

      if (exif.latitude !== null && exif.longitude !== null) {
        location = await reverseGeocode(exif.latitude, exif.longitude)
      }

      const img = await loadImageFromFile(file)
      let canvas: HTMLCanvasElement

      if (applyWatermark) {
        canvas = await renderPhotoWithWatermark(img, {
          location,
          capturedAt: exif.capturedAt,
          note: note || 'Captured by GPS Map Camera',
        })
      } else {
        canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas tidak tersedia')
        ctx.drawImage(img, 0, 0)
      }

      const compressed = await compressCanvasToMaxBytes(canvas)

      onProcessed(
        {
          ...compressed,
          fileName: `sholat_${exif.capturedAt.getTime()}.jpg`,
          capturedAt: exif.capturedAt,
          source: 'gallery',
          location,
          hasWatermark: applyWatermark,
        },
        { hasExifDate: exif.hasExifDate }
      )
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membaca foto dari galeri'
      )
    } finally {
      setIsProcessing(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="sr-only"
        id="gallery-photo-input"
      />

      <motion.label
        htmlFor="gallery-photo-input"
        whileTap={{ scale: motionTokens.scale.press }}
        transition={springs.snappy}
        className="flex min-h-[240px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-emerald-400/40 bg-[#121816] p-6 text-center transition-colors hover:border-emerald-400/70 hover:bg-[#161F1C]"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-400">
          <ImagePlus className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[#F4F7F5]">
            {isProcessing
              ? 'Membaca waktu EXIF & mengompres foto...'
              : 'Pilih Foto Sholat dari Galeri iPhone'}
          </p>
          <p className="text-xs text-[#9BA8A2]">
            Otomatis membaca jam jepret (EXIF), mendeteksi jenis sholat, dan
            kompres ≤ 1 MB.
          </p>
        </div>
      </motion.label>

      <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121816] px-4 py-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[#F4F7F5]">
            Tempel Watermark GPS Map Camera
          </p>
          <p className="text-[11px] text-[#9BA8A2]">
            Matikan jika foto sudah punya watermark dari aplikasi GPS Map Camera
          </p>
        </div>
        <input
          type="checkbox"
          checked={applyWatermark}
          onChange={(e) => setApplyWatermark(e.target.checked)}
          className="h-5 w-5 accent-emerald-400"
        />
      </label>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 text-[11px] text-[#9BA8A2]">
        <div className="flex items-center gap-1.5 rounded-xl border border-white/8 bg-[#121816] px-3 py-2.5">
          <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>Baca EXIF Jam</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-white/8 bg-[#121816] px-3 py-2.5">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>Baca GPS EXIF</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-white/8 bg-[#121816] px-3 py-2.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>Auto ≤ 1 MB</span>
        </div>
      </div>
    </div>
  )
}
