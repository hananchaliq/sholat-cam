import type { FormEntryMapping, StudentProfile, WorkerConfig } from '../types/ibadah'

const PROFILE_KEY = 'sholatcam_profile_v1'
const MAPPING_KEY = 'sholatcam_form_mapping_v1'
const WORKER_KEY = 'sholatcam_worker_v1'

export const DEFAULT_PROFILE: StudentProfile = {
  namaSiswa: '',
  kelas: '',
  jenisKelamin: '',
  customNote: 'Captured by GPS Map Hanan',
}

export const DEFAULT_MAPPING: FormEntryMapping = {
  namaSiswa: '',
  kelas: '',
  jenisKelamin: '',
  hariTanggal: '',
  waktuIbadah: '',
  jenisIbadah: '',
}

export function loadProfile(): StudentProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (!raw) return DEFAULT_PROFILE
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_PROFILE
  }
}

export function saveProfile(profile: StudentProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
}

export function loadFormMapping(): FormEntryMapping {
  try {
    const raw = localStorage.getItem(MAPPING_KEY)
    if (!raw) return DEFAULT_MAPPING
    return { ...DEFAULT_MAPPING, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_MAPPING
  }
}

export function saveFormMapping(mapping: FormEntryMapping): void {
  localStorage.setItem(MAPPING_KEY, JSON.stringify(mapping))
}

export const DEFAULT_DOCS_ID = '1X7qImiF13UCqWBapT9Hnxn621DkuJGMrRK_9hl1oaJQ'

export const DEFAULT_WORKER: WorkerConfig = {
  workerUrl: '',
  workerSecret: '',
  googleDocsId: DEFAULT_DOCS_ID,
}

export function loadWorkerConfig(): WorkerConfig {
  try {
    const raw = localStorage.getItem(WORKER_KEY)
    if (!raw) return DEFAULT_WORKER
    const merged = { ...DEFAULT_WORKER, ...JSON.parse(raw) }
    if (!merged.googleDocsId?.trim()) merged.googleDocsId = DEFAULT_DOCS_ID
    return merged
  } catch {
    return DEFAULT_WORKER
  }
}

export function saveWorkerConfig(config: WorkerConfig): void {
  localStorage.setItem(WORKER_KEY, JSON.stringify(config))
}
