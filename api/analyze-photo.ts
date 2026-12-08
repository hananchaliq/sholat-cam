import type { IncomingMessage, ServerResponse } from 'node:http'

const ACTIVE_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
] as const

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])

const MAX_BASE64_LENGTH = 2_000_000 // ~1.5 MB binary

export const CATATAN_PRESETS = [
  'Berjamaah di Masjid',
  'Berjamaah di Mushola',
  'Sholat di Tempat Kerja',
  'Sholat di Kos',
  'Munfarid di Rumah',
  'Tadarus Al-Quran',
] as const

export type CatatanPreset = (typeof CATATAN_PRESETS)[number]

interface AnalyzeRequestBody {
  imageBase64?: string
  mimeType?: string
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req: IncomingMessage): Promise<AnalyzeRequestBody> {
  const chunks: Buffer[] = []
  let total = 0

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_BASE64_LENGTH + 4096) {
      throw new Error('PAYLOAD_TOO_LARGE')
    }
    chunks.push(buf)
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(raw) as AnalyzeRequestBody
}

function matchCatatanFromText(text: string): CatatanPreset | null {
  const lower = text.toLowerCase().trim()
  if (!lower) return null

  const exact = CATATAN_PRESETS.find((p) => p.toLowerCase() === lower)
  if (exact) return exact

  if (/\b(tadarus|mengaji|ngaji|al[\s-]?qur'?an|mushaf)\b/i.test(lower)) {
    return 'Tadarus Al-Quran'
  }
  if (/\b(mushol+a|musal+a|surau|langgar)\b/i.test(lower)) {
    return 'Berjamaah di Mushola'
  }
  if (/\b(masjid|mesjid)\b/i.test(lower)) {
    return 'Berjamaah di Masjid'
  }
  if (/\b(kos|kost|kosan|asrama|pondokan)\b/i.test(lower)) {
    return 'Sholat di Kos'
  }
  if (
    /\b(tempat\s*kerja|ditempat\s*kerja|kantor|office|perusahaan|bengkel|workshop|studio|toko|ruko|pkl|magang|kerja)\b|\b(?:pt|cv)\.?\s+/i.test(
      lower
    )
  ) {
    return 'Sholat di Tempat Kerja'
  }
  if (
    /\b(munfarid|sendiri)\b|\brumah\b(?!\s+(?:sakit|makan|dinas|ibadah|tahanan|potong))/i.test(
      lower
    )
  ) {
    return 'Munfarid di Rumah'
  }
  return null
}

/**
 * Normalizes AI's detected prayer situation into one of the 6 canonical catatan presets.
 * Never blindly defaults to "Berjamaah di Masjid" when the situation is genuinely unknown.
 */
export function normalizeSuggestedCatatan(
  rawCatatan?: string | null,
  jenisIbadah?: string | null,
  locationText?: string | null
): CatatanPreset | null {
  if (typeof rawCatatan === 'string' && rawCatatan.trim()) {
    const matched = matchCatatanFromText(rawCatatan)
    if (matched) return matched
  }

  if (typeof locationText === 'string' && locationText.trim()) {
    const fromLocation = matchCatatanFromText(locationText)
    if (fromLocation) return fromLocation
  }

  if (
    typeof jenisIbadah === 'string' &&
    jenisIbadah.toUpperCase().trim() === 'NGAJI BERSAMA'
  ) {
    return 'Tadarus Al-Quran'
  }

  return null
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    sendJson(res, 503, { error: 'AI service belum dikonfigurasi di server' })
    return
  }

  let body: AnalyzeRequestBody
  try {
    body = await readJsonBody(req)
  } catch (err) {
    const isTooLarge =
      err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE'
    sendJson(res, isTooLarge ? 413 : 400, {
      error: isTooLarge ? 'Ukuran gambar terlalu besar' : 'Payload JSON tidak valid',
    })
    return
  }

  const imageBase64 = body.imageBase64?.trim()
  const mimeType = body.mimeType?.trim() || 'image/jpeg'

  if (!imageBase64 || imageBase64.length > MAX_BASE64_LENGTH) {
    sendJson(res, 400, { error: 'Data gambar tidak valid atau melebihi batas' })
    return
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    sendJson(res, 400, { error: 'Format gambar harus JPEG, PNG, atau WebP' })
    return
  }

  const prompt = `Analisis foto ini untuk laporan ibadah siswa sekolah.
Periksa apakah foto ini memiliki watermark teks (seperti GPS Map Camera: tanggal, jam, alamat) dan amati visual lingkungan ruangan untuk menentukan dokumentasi sholat/ibadah serta tempat/situasinya.
PENTING:
1. Format tanggal pada watermark Indonesia selalu DD/MM/YYYY (Hari/Bulan/Tahun), BUKAN MM/DD/YYYY. Contoh: "03/12/2026" atau "Kamis, 03/12/2026" berarti 3 Desember 2026 -> "2026-12-03".
2. Format jam HARUS 24 JAM ("HH:mm") yang PERSIS sesuai teks di gambar:
   - Jika tertulis 24 jam (misal "18:57", "18.57", "14:34"), tulis PERSIS "18:57", "14:34" (JANGAN diubah jadi 06:57!).
   - Jika tertulis AM/PM, konversi ke 24 jam dengan benar: "6:57 PM" -> "18:57", "4:16 AM" -> "04:16", "12:30 PM" -> "12:30", "12:15 AM" -> "00:15".
3. Tentukan "jenisIbadah" sesuai tab Google Docs berikut:
   - "SUBUH" (sekitar 03:45–05:45)
   - "DZUHUR" (sekitar 11:15–14:30, termasuk Shalat Jum'at -> selalu tulis "DZUHUR")
   - "ASHAR" (sekitar 14:31–17:30)
   - "MAGHRIB" (sekitar 17:31–18:55)
   - "ISYA" (sekitar 18:56–23:59)
   - "DHUHA" (sholat pagi sekitar 06:00–11:10)
   - "NGAJI BERSAMA" (jika terlihat sedang membaca Al-Quran / tadarus / mengaji)
   - "TAHAJUD" (sholat malam sekitar 00:30–03:44)
4. Tentukan "suggestedCatatan" berdasarkan SITUASI NYATA ruangan di foto DAN teks alamat/catatan di watermark (JANGAN asal mengisi "Berjamaah di Masjid" untuk semua foto!):
   - "Berjamaah di Masjid": terlihat masjid luas, mihrab/mimbar, karpet saf panjang masjid, banyak jamaah, atau watermark menyebut "Masjid".
   - "Berjamaah di Mushola": terlihat mushola kecil/langgar/ruang sholat umum bersama jamaah, atau watermark menyebut "Mushola"/"Surau".
   - "Sholat di Tempat Kerja": terlihat ruang kantor, meja kerja/komputer, bengkel, lab, toko, studio, ruang PKL/magang, atau watermark menyebut kantor/PT/CV/perusahaan/tempat kerja.
   - "Sholat di Kos": terlihat kamar kos/asrama (kasur/ranjang, lemari kecil, meja belajar di kamar sempit, sajadah di lantai kamar kos), atau watermark menyebut "Kos"/"Kost"/"Asrama".
   - "Munfarid di Rumah": terlihat sholat sendiri di ruang tamu/keluarga/kamar rumah.
   - "Tadarus Al-Quran": jika sedang membaca Al-Quran / mengaji / mushaf Al-Quran terbuka.
   - Jika situasi/lokasi benar-benar tidak dapat dikenali dari visual maupun alamat watermark, isi null.
Balas HANYA JSON valid tanpa markdown dengan struktur:
{
  "isPrayerPhoto": boolean,
  "detectedDate": "YYYY-MM-DD" atau null jika tidak ada teks tanggal di gambar,
  "detectedTime": "HH:mm" (format 24 jam) atau null jika tidak ada teks jam di gambar,
  "jenisIbadah": salah satu dari ["SUBUH","DZUHUR","ASHAR","MAGHRIB","ISYA","DHUHA","NGAJI BERSAMA","TAHAJUD"] atau null,
  "suggestedCatatan": salah satu dari ["Berjamaah di Masjid","Berjamaah di Mushola","Sholat di Tempat Kerja","Sholat di Kos","Munfarid di Rumah","Tadarus Al-Quran"] atau null,
  "locationText": string singkat lokasi dari watermark atau null,
  "reason": string singkat bahasa Indonesia (maksimal 12 kata)
}`

  for (const model of ACTIVE_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType,
                      data: imageBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      )

      if (!response.ok) continue

      const data = await response.json()
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
      if (!text) continue

      const cleaned = String(text)
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim()
      const parsed = JSON.parse(cleaned) as Record<string, unknown>

      const suggestedCatatan = normalizeSuggestedCatatan(
        typeof parsed.suggestedCatatan === 'string' ? parsed.suggestedCatatan : null,
        typeof parsed.jenisIbadah === 'string' ? parsed.jenisIbadah : null,
        typeof parsed.locationText === 'string' ? parsed.locationText : null
      )

      sendJson(res, 200, {
        model,
        result: {
          ...parsed,
          suggestedCatatan,
        },
      })
      return
    } catch {
      continue
    }
  }

  sendJson(res, 502, { error: 'Semua model AI sedang sibuk, coba lagi.' })
}
