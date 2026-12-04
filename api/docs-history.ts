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
}

type PrayerHistoryMap = Record<string, Record<string, PrayerHistoryEntry>>

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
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
  const upper = title.toUpperCase().trim()
  if (upper === 'SUBUH') return 'SUBUH'
  if (upper === 'DHUHUR' || upper === 'DZUHUR') return 'DZUHUR'
  if (upper === 'ASHAR') return 'ASHAR'
  if (upper === 'MAGRIB' || upper === 'MAGHRIB') return 'MAGHRIB'
  if (upper === 'ISYA') return 'ISYA'
  return null
}

function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmy) {
    const [, d, m, y] = dmy
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  return trimmed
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

    const doc = (await docRes.json()) as {
      tabs?: Array<{
        tabProperties?: { title?: string }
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
      }>
    }

    const history: PrayerHistoryMap = {}

    for (const tab of doc.tabs ?? []) {
      const title = tab.tabProperties?.title || ''
      const prayerType = mapTabTitleToPrayerType(title)
      if (!prayerType) continue

      const tableEl = (tab.documentTab?.body?.content ?? []).find((c) => c.table)
      const rows = tableEl?.table?.tableRows ?? []

      for (const row of rows.slice(1)) {
        const cells = row.tableCells ?? []
        const rawDate = cells[1] ? extractCellText(cells[1]) : ''
        const dateKey = normalizeDateString(rawDate)
        if (!dateKey) continue

        const waktu = cells[2] ? extractCellText(cells[2]) : ''
        if (!history[dateKey]) history[dateKey] = {}
        history[dateKey][prayerType] = {
          sentAt: dateKey,
          waktu: waktu || '--:--',
          source: 'auto',
        }
      }
    }

    sendJson(res, 200, { ok: true, history })
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Gagal mengambil riwayat dari Google Docs',
    })
  }
}
