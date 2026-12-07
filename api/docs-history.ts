import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

interface ServiceAccountKey {
  client_email: string
  private_key: string
}

interface PrayerHistoryEntry {
  sentAt: string
  waktu: string
  source: 'auto' | 'manual'
  tabTitle?: string
}

type PrayerHistoryMap = Record<string, Record<string, PrayerHistoryEntry>>

interface DocTab {
  tabProperties?: { tabId?: string; title?: string }
  documentTab?: {
    body?: {
      content?: Array<{
        table?: {
          tableRows?: Array<{
            tableCells?: Array<{
              content?: Array<{
                paragraph?: {
                  elements?: Array<{ textRun?: { content?: string } }>
                }
              }>
            }>
          }>
        }
      }>
    }
  }
  childTabs?: DocTab[]
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  januari: '01',
  feb: '02',
  februari: '02',
  mar: '03',
  maret: '03',
  apr: '04',
  april: '04',
  mei: '05',
  may: '05',
  jun: '06',
  juni: '06',
  jul: '07',
  juli: '07',
  agu: '08',
  ags: '08',
  agustus: '08',
  aug: '08',
  sep: '09',
  sept: '09',
  september: '09',
  okt: '10',
  oktober: '10',
  oct: '10',
  nov: '11',
  november: '11',
  des: '12',
  desember: '12',
  dec: '12',
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
  res.end(JSON.stringify(body))
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

async function getGoogleAccessToken(sa: ServiceAccountKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/documents.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  )
  const unsigned = `${header}.${claim}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(unsigned)
  const signature = base64Url(signer.sign(sa.private_key))

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  if (!res.ok) {
    throw new Error(`Gagal autentikasi Service Account (${res.status})`)
  }
  const data = (await res.json()) as { access_token: string }
  return data.access_token
}

function mapTabTitleToPrayerType(title: string): string | null {
  const upper = title.toUpperCase().replace(/\s+/g, ' ').trim()
  if (!upper || upper === 'TAB 1' || upper.includes('TEMPLATE')) return null
  if (upper.includes('SUBUH')) return 'SUBUH'
  if (
    upper.includes('DHUHUR') ||
    upper.includes('DZUHUR') ||
    upper.includes('JUMAT') ||
    upper.includes("JUM'AT")
  ) {
    return 'DZUHUR'
  }
  if (upper.includes('ASHAR') || upper.includes('ASAR')) return 'ASHAR'
  if (upper.includes('MAGRIB') || upper.includes('MAGHRIB')) return 'MAGHRIB'
  if (upper.includes('ISYA') || upper.includes('ISHA')) return 'ISYA'
  if (upper.includes('DHUHA') || upper.includes('DUHA')) return 'DHUHA'
  if (upper.includes('MENGAJI') || upper.includes('NGAJI')) return 'NGAJI BERSAMA'
  if (upper.includes('TAHAJJUD') || upper.includes('TAHAJUD')) return 'TAHAJUD'
  return null
}

function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const ymd = trimmed.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (ymd) {
    const [, y, m, d] = ymd
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (dmy) {
    const [, d, m, y] = dmy
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  // Indonesian textual date: e.g. "04 Des 2026" or "4 Desember 2026"
  const textMatch = trimmed.match(/(\d{1,2})\s+([a-zA-Z]+),?\s+(\d{4})/)
  if (textMatch) {
    const [, d, monRaw, y] = textMatch
    const mon = MONTH_MAP[monRaw.toLowerCase()]
    if (mon) return `${y}-${mon}-${d.padStart(2, '0')}`
  }

  return null
}

function normalizeTimeString(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return '--:--'
  const match = trimmed.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i)
  if (!match) return trimmed
  let hh = Number(match[1])
  const mm = match[2]
  const ampm = match[3]?.toUpperCase()
  if (ampm === 'PM' && hh < 12) hh += 12
  if (ampm === 'AM' && hh === 12) hh = 0
  return `${String(hh).padStart(2, '0')}:${mm}`
}

function extractCellText(cell: {
  content?: Array<{
    paragraph?: {
      elements?: Array<{ textRun?: { content?: string } }>
    }
  }>
}): string {
  return (cell.content ?? [])
    .flatMap((c) => c.paragraph?.elements ?? [])
    .map((e) => e.textRun?.content ?? '')
    .join('')
    .trim()
}

function collectTabs(tabs?: DocTab[]): DocTab[] {
  const result: DocTab[] = []
  for (const tab of tabs ?? []) {
    result.push(tab)
    if (tab.childTabs?.length) {
      result.push(...collectTabs(tab.childTabs))
    }
  }
  return result
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  const rawSa = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!rawSa) {
    sendJson(res, 503, { error: 'GOOGLE_SERVICE_ACCOUNT_JSON belum dikonfigurasi' })
    return
  }

  let sa: ServiceAccountKey
  try {
    sa = JSON.parse(rawSa) as ServiceAccountKey
  } catch {
    sendJson(res, 500, { error: 'Format GOOGLE_SERVICE_ACCOUNT_JSON tidak valid' })
    return
  }

  const url = new URL(req.url || '/', 'http://localhost')
  const rawDocId = (url.searchParams.get('docId') || '').trim()
  const docMatch = rawDocId.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  const docId = (docMatch ? docMatch[1] : rawDocId).trim()

  if (!docId) {
    sendJson(res, 400, { error: 'docId wajib diisi' })
    return
  }

  try {
    const token = await getGoogleAccessToken(sa)
    const docRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?includeTabsContent=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (!docRes.ok) {
      const txt = await docRes.text()
      throw new Error(`Gagal membaca Google Docs (${docRes.status}): ${txt.slice(0, 120)}`)
    }

    const doc = (await docRes.json()) as { tabs?: DocTab[] }
    const history: PrayerHistoryMap = {}
    const tabCounts: Record<string, number> = {}

    for (const tab of collectTabs(doc.tabs)) {
      const title = tab.tabProperties?.title || ''
      const prayerType = mapTabTitleToPrayerType(title)
      if (!prayerType) continue

      const tableEl = (tab.documentTab?.body?.content ?? []).find((c) => c.table)
      const rows = tableEl?.table?.tableRows ?? []
      let count = 0

      for (const row of rows.slice(1)) {
        const cells = row.tableCells ?? []
        const rawDate = cells[1] ? extractCellText(cells[1]) : ''
        const dateKey = normalizeDateString(rawDate)
        if (!dateKey) continue

        const rawTime = cells[2] ? extractCellText(cells[2]) : ''
        const waktu = normalizeTimeString(rawTime)
        if (!history[dateKey]) history[dateKey] = {}
        history[dateKey][prayerType] = {
          sentAt: dateKey,
          waktu,
          source: 'auto',
          tabTitle: title,
        }
        count += 1
      }
      tabCounts[prayerType] = count
    }

    sendJson(res, 200, {
      ok: true,
      history,
      tabCounts,
      syncedAt: new Date().toISOString(),
    })
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Gagal mengambil riwayat dari Google Docs',
    })
  }
}
