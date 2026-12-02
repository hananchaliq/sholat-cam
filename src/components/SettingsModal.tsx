import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X, Link2, Smartphone } from 'lucide-react'
import type { FormEntryMapping, StudentProfile } from '../types/ibadah'
import { extractEntryIdsFromUrl } from '../lib/googleFormHelper'
import { springs } from '../lib/motionTokens'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  profile: StudentProfile
  onChangeProfile: (next: StudentProfile) => void
  mapping: FormEntryMapping
  onChangeMapping: (next: FormEntryMapping) => void
}

export function SettingsModal({
  open,
  onClose,
  profile,
  onChangeProfile,
  mapping,
  onChangeMapping,
}: SettingsModalProps) {
  const [pasteUrl, setPasteUrl] = useState('')
  const [parseMessage, setParseMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const handleParsePrefilledUrl = () => {
    const keys = extractEntryIdsFromUrl(pasteUrl)
    if (keys.length === 0) {
      setParseMessage('Tidak ditemukan parameter entry.* pada link tersebut.')
      return
    }
    onChangeMapping({
      namaSiswa: keys[0] ?? mapping.namaSiswa,
      kelas: keys[1] ?? mapping.kelas,
      jenisKelamin: keys[2] ?? mapping.jenisKelamin,
      hariTanggal: keys[3] ?? mapping.hariTanggal,
      waktuIbadah: keys[4] ?? mapping.waktuIbadah,
      jenisIbadah: keys[5] ?? mapping.jenisIbadah,
    })
    setParseMessage(`Berhasil memetakan ${keys.length} kolom dari link!`)
    setPasteUrl('')
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-xs sm:items-center"
          onClick={onClose}
        >
          <motion.div
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={springs.smooth}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/12 bg-[#121816] p-5 text-[#F4F7F5] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="settings-title" className="text-base font-bold">
                Pengaturan SholatCam
              </h2>
              <button
                type="button"
                aria-label="Tutup pengaturan"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9BA8A2] hover:bg-white/8 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Custom Note for Watermark */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#9BA8A2]">
                  Teks Note Watermark Kamera
                </label>
                <input
                  type="text"
                  value={profile.customNote}
                  onChange={(e) =>
                    onChangeProfile({ ...profile, customNote: e.target.value })
                  }
                  placeholder="Captured by GPS Map Camera"
                  className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {/* Google Form Pre-fill Mapping */}
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0B0F0E] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <Link2 className="h-4 w-4" />
                  <span>Auto-Fill Kolom Google Form</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#9BA8A2]">
                  Karena Google Form sekolah mewajibkan login Google, tempel
                  link <em>Pre-filled</em> dari form tersebut di sini sekali
                  saja agar kolom Nama, Kelas, Tanggal, Waktu &amp; Jenis Ibadah
                  otomatis terisi saat dibuka.
                </p>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                    placeholder="https://docs.google.com/forms/...&entry.123=..."
                    className="min-h-[40px] flex-1 rounded-lg border border-white/12 bg-[#121816] px-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleParsePrefilledUrl}
                    className="min-h-[40px] rounded-lg bg-emerald-400 px-3 text-xs font-semibold text-[#0B0F0E]"
                  >
                    Ekstrak
                  </button>
                </div>

                {parseMessage && (
                  <p className="text-[11px] text-emerald-300">{parseMessage}</p>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  {(
                    [
                      ['namaSiswa', 'Nama Siswa'],
                      ['kelas', 'Kelas'],
                      ['jenisKelamin', 'Jenis Kelamin'],
                      ['hariTanggal', 'Hari/Tanggal'],
                      ['waktuIbadah', 'Waktu Ibadah'],
                      ['jenisIbadah', 'Jenis Ibadah'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1">
                      <span className="text-[#9BA8A2]">{label}</span>
                      <input
                        type="text"
                        value={mapping[key]}
                        placeholder="entry.xxxxxx"
                        onChange={(e) =>
                          onChangeMapping({ ...mapping, [key]: e.target.value })
                        }
                        className="font-mono-nums min-h-[36px] rounded-lg border border-white/10 bg-[#121816] px-2 text-[11px] text-white focus:border-emerald-400 focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* iPhone PWA Install Guide */}
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0B0F0E] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F7F5]">
                  <Smartphone className="h-4 w-4 text-emerald-400" />
                  <span>Cara Install di iPhone (PWA)</span>
                </div>
                <ol className="list-inside list-decimal space-y-1 text-[11px] text-[#9BA8A2]">
                  <li>Buka web ini di Safari iPhone.</li>
                  <li>Ketuk ikon Share (kotak dengan panah ke atas).</li>
                  <li>
                    Pilih <strong className="text-white">Add to Home Screen</strong>.
                  </li>
                </ol>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
