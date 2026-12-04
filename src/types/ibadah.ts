export const KELAS_OPTIONS = [
  'XII PPLG 1',
  'XII PPLG 2',
  'XII PPLG 3',
  'XII DKV 1',
  'XII DKV 2',
] as const

export type KelasOption = (typeof KELAS_OPTIONS)[number]

export const JENIS_KELAMIN_OPTIONS = ['LAKI-LAKI', 'PEREMPUAN'] as const
export type JenisKelamin = (typeof JENIS_KELAMIN_OPTIONS)[number]

export const PRAYER_OPTIONS = [
  'MAGHRIB',
  'ISYA',
  'SUBUH',
  'DZUHUR',
  'ASHAR',
  'DHUHA',
  'TAHAJUD',
  'NGAJI BERSAMA',
  "SHALAT JUM'AT",
] as const

export type PrayerType = (typeof PRAYER_OPTIONS)[number]

export interface StudentProfile {
  namaSiswa: string
  kelas: KelasOption | ''
  jenisKelamin: JenisKelamin | ''
  customNote: string
}

export interface LocationInfo {
  latitude: number
  longitude: number
  regionTitle: string
  fullAddress: string
  countryCode?: string
}

export interface FormEntryMapping {
  namaSiswa: string
  kelas: string
  jenisKelamin: string
  hariTanggal: string
  waktuIbadah: string
  jenisIbadah: string
}

export interface WorkerConfig {
  workerUrl: string
  workerSecret: string
  googleDocsId?: string
}

export interface ProcessedPhoto {
  blob: Blob
  dataUrl: string
  fileName: string
  sizeBytes: number
  width: number
  height: number
  capturedAt: Date
  source: 'camera' | 'gallery'
  location: LocationInfo | null
  hasWatermark: boolean
}
