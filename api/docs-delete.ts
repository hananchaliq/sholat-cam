import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 16_384

// Exact column widths summing to 510 pt (matches 612 pt page - 51 pt left - 51 pt right):
// No (34) | Tanggal (88) | Waktu (56) | Foto (182) | Catatan (150)
export const TABLE_COL_WIDTHS_PT = [34, 88, 56, 182, 150] as const

interface ServiceAccountKey {
  client_email: string
  private_key: string
}

interface DocParagraphElement {
  textRun?: { content?: string }
}

export interface DocTableCell {
  content?: Array<{
    startIndex?: number
    endIndex?: number
    paragraph?: {
      elements?: DocParagraphElement[]
    }
  }>
}

export interface DocTableRow {
  tableCells?: DocTableCell[]
}

interface DocTableElement {
  startIndex?: number
  table?: {
    tableRows?: DocTableRow[]
  }
}

interface DocTab {
  tabProperties?: { tabId?: string; title?: string }
  documentTab?: { body?: { content?: Array<Record<string, unknown>> } }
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

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, max-age=0'
  )
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    docId?: string
    tanggal?: string
    waktu?: string
    jenisIbadah?: string
  }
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
      scope: 'https://www.googleapis.com/auth/documents',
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
    const txt = await res.text()
    throw new Error(
      `Gagal autentikasi Service Account (${res.status}): ${txt.slice(0, 120)}`
    )
  }
  const data = (await res.json()) as { access_token: string }
  return data.access_token
}

export function normalizeTabCandidates(prayer: string): string[] {
  const upper = prayer.toUpperCase().trim()
  if (upper === 'SUBUH') return ['SUBUH']
  if (
    upper === 'DZUHUR' ||
    upper === 'DHUHUR' ||
    upper === "SHALAT JUM'AT" ||
    upper === 'JUMAT' ||
    upper === 'DHUHUR&JUMAT'
  ) {
    return ['DHUHUR&JUMAT', 'DHUHUR', 'DZUHUR', 'JUMAT']
  }
  if (upper === 'ASHAR' || upper === 'ASAR') return ['ASHAR', 'ASAR']
  if (upper === 'MAGHRIB' || upper === 'MAGRIB') return ['MAGRIB', 'MAGHRIB']
  if (upper === 'ISYA' || upper === 'ISHA') return ['ISYA', 'ISHA']
  if (upper === 'DHUHA' || upper === 'DUHA') return ['DHUHA', 'DUHA']
  if (upper === 'NGAJI BERSAMA' || upper === 'MENGAJI' || upper === 'NGAJI') {
    return ['MENGAJI', 'NGAJI BERSAMA', 'NGAJI']
  }
  if (upper === 'TAHAJUD' || upper === 'TAHAJJUD') {
    return ['TAHAJJUD', 'TAHAJUD']
  }
  return [upper]
}

export function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const ymd = trimmed.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (ymd) {
    const [, y, m, d] = ymd
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  const dmy = trimmed.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (dmy) {
    const [, d, m, y] = dmy
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  const textMatch = trimmed.match(/(\d{1,2})\s+([a-zA-Z]+),?\s+(\d{4})/)
  if (textMatch) {
    const [, d, monRaw, y] = textMatch
    const mon = MONTH_MAP[monRaw.toLowerCase()]
    if (mon) return `${y}-${mon}-${d.padStart(2, '0')}`
  }

  return null
}

export function normalizeTimeKey(raw?: string): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '--:--') return null
  const match = trimmed.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i)
  if (!match) return null
  let hh = Number(match[1])
  const mm = match[2]
  const ampm = match[3]?.toUpperCase()
  if (ampm === 'PM' && hh < 12) hh += 12
  if (ampm === 'AM' && hh === 12) hh = 0
  if (hh < 0 || hh > 23) return null
  return `${String(hh).padStart(2, '0')}:${mm}`
}

export function extractCellText(cell?: DocTableCell): string {
  return (cell?.content ?? [])
    .flatMap((c) => c.paragraph?.elements ?? [])
    .map((e) => e.textRun?.content ?? '')
    .join('')
    .trim()
}

const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{15,128}$/
const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/sholat\.naan\.my\.id$/i,
  /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
]

export function isValidDocId(docId: string): boolean {
  return DOC_ID_REGEX.test(docId)
}

export function isAllowedOrigin(origin?: string): boolean {
  if (!origin) return true // Native iOS URLSession or same-origin non-CORS requests
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin.trim()))
}

export function findMatchingRowIndices(
  rows: DocTableRow[],
  targetDate: string,
  targetTime?: string
): number[] {
  const normalizedTargetDate = normalizeDateString(targetDate)
  if (!normalizedTargetDate) return []

  const dateMatches: number[] = []
  for (let i = 1; i < rows.length; i++) {
    const rawDate = extractCellText(rows[i]?.tableCells?.[1])
    if (normalizeDateString(rawDate) === normalizedTargetDate) {
      dateMatches.push(i)
    }
  }

  if (dateMatches.length <= 1) return dateMatches

  const normalizedTargetTime = normalizeTimeKey(targetTime)
  if (!normalizedTargetTime) return dateMatches

  // When multiple rows share a date and caller specified an exact time, delete ONLY matching times
  return dateMatches.filter((rowIdx) => {
    const rawTime = extractCellText(rows[rowIdx]?.tableCells?.[2])
    return normalizeTimeKey(rawTime) === normalizedTargetTime
  })
}

export function buildRowDeletionRequests(
  tabId: string,
  tableStartIndex: number,
  totalRows: number,
  matchedRowIndices: number[]
): Array<Record<string, unknown>> {
  const uniqueDesc = Array.from(
    new Set(matchedRowIndices.filter((i) => i >= 1 && i < totalRows))
  ).sort((a, b) => b - a)

  if (uniqueDesc.length === 0) return []

  const requests: Array<Record<string, unknown>> = []

  // Guard: never collapse the table to header-only; append a clean blank row first
  if (totalRows - uniqueDesc.length <= 1) {
    requests.push({
      insertTableRow: {
        tableCellLocation: {
          tableStartLocation: { tabId, index: tableStartIndex },
          rowIndex: totalRows - 1,
          columnIndex: 0,
        },
        insertBelow: true,
      },
    })
  }

  // Delete matched rows in strictly descending order so earlier rowIndices never shift
  for (const rowIndex of uniqueDesc) {
    requests.push({
      deleteTableRow: {
        tableCellLocation: {
          tableStartLocation: { tabId, index: tableStartIndex },
          rowIndex,
          columnIndex: 0,
        },
      },
    })
  }

  return requests
}

export function buildTableLayoutRequests(
  tabId: string,
  tableStartIndex: number,
  rowCount: number
): Array<Record<string, unknown>> {
  const reqs: Array<Record<string, unknown>> = TABLE_COL_WIDTHS_PT.map(
    (widthPt, colIdx) => ({
      updateTableColumnProperties: {
        tableStartLocation: { tabId, index: tableStartIndex },
        columnIndices: [colIdx],
        tableColumnProperties: {
          widthType: 'FIXED_WIDTH',
          width: { magnitude: widthPt, unit: 'PT' },
        },
        fields: 'width,widthType',
      },
    })
  )

  reqs.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { tabId, index: tableStartIndex },
          rowIndex: 0,
          columnIndex: 0,
        },
        rowSpan: rowCount,
        columnSpan: TABLE_COL_WIDTHS_PT.length,
      },
      tableCellStyle: {
        contentAlignment: 'MIDDLE',
        paddingTop: { magnitude: 4, unit: 'PT' },
        paddingBottom: { magnitude: 4, unit: 'PT' },
        paddingLeft: { magnitude: 5, unit: 'PT' },
        paddingRight: { magnitude: 5, unit: 'PT' },
      },
      fields:
        'contentAlignment,paddingTop,paddingBottom,paddingLeft,paddingRight',
    },
  })

  return reqs
}

export function buildRenumberAndLayoutRequests(
  tabId: string,
  tableStartIndex: number,
  freshRows: DocTableRow[]
): Array<Record<string, unknown>> {
  interface IndexedMutation {
    index: number
    request: Record<string, unknown>
  }

  const mutations: IndexedMutation[] = []

  for (let r = 1; r < freshRows.length; r++) {
    const noCell = freshRows[r]?.tableCells?.[0]
    const currentNo = extractCellText(noCell)
    const desiredNo = String(r)
    if (currentNo === desiredNo) continue

    const cellContent = noCell?.content ?? []
    const firstStartIdx = cellContent[0]?.startIndex
    const lastEndIdx = cellContent[cellContent.length - 1]?.endIndex
    if (typeof firstStartIdx !== 'number') continue

    if (typeof lastEndIdx === 'number' && lastEndIdx - 1 > firstStartIdx) {
      mutations.push({
        index: firstStartIdx,
        request: {
          deleteContentRange: {
            range: { tabId, startIndex: firstStartIdx, endIndex: lastEndIdx - 1 },
          },
        },
      })
    }

    mutations.push({
      index: firstStartIdx,
      request: {
        insertText: {
          location: { tabId, index: firstStartIdx },
          text: desiredNo,
        },
      },
    })
  }

  mutations.sort((a, b) => {
    if (b.index !== a.index) return b.index - a.index
    const aIsDelete = 'deleteContentRange' in a.request ? 0 : 1
    const bIsDelete = 'deleteContentRange' in b.request ? 0 : 1
    return aIsDelete - bIsDelete
  })

  return [
    ...mutations.map((m) => m.request),
    ...buildTableLayoutRequests(tabId, tableStartIndex, freshRows.length),
  ]
}

function collectTabs(tabs?: DocTab[]): DocTab[] {
  const out: DocTab[] = []
  for (const t of tabs ?? []) {
    out.push(t)
    if (t.childTabs?.length) out.push(...collectTabs(t.childTabs))
  }
  return out
}

async function fetchDocumentTabs(
  docId: string,
  token: string
): Promise<DocTab[]> {
  const docRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?includeTabsContent=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  if (!docRes.ok) {
    const txt = await docRes.text()
    throw new Error(
      `Gagal membaca Google Docs (${docRes.status}): ${txt.slice(0, 120)}`
    )
  }
  const docData = (await docRes.json()) as { tabs?: DocTab[] }
  return collectTabs(docData.tabs)
}

async function batchUpdateDoc(
  docId: string,
  token: string,
  requests: Array<Record<string, unknown>>
): Promise<void> {
  if (requests.length === 0) return
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  )
  if (!res.ok) {
    const txt = await res.text()
    throw new Error(
      `Gagal memperbarui Google Docs (${res.status}): ${txt.slice(0, 160)}`
    )
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  const originHeader = Array.isArray(req.headers.origin)
    ? req.headers.origin[0]
    : req.headers.origin
  if (!isAllowedOrigin(originHeader)) {
    sendJson(res, 403, { error: 'Origin tidak diizinkan' })
    return
  }

  const requestedWith = Array.isArray(req.headers['x-requested-with'])
    ? req.headers['x-requested-with'][0]
    : req.headers['x-requested-with']
  if ((requestedWith || '').trim() !== 'SholatCam') {
    sendJson(res, 403, { error: 'Header autentikasi klien tidak valid' })
    return
  }

  const rawSa = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!rawSa) {
    sendJson(res, 503, {
      error:
        'GOOGLE_SERVICE_ACCOUNT_JSON belum dipasang di Vercel Environment Variables.',
    })
    return
  }

  let sa: ServiceAccountKey
  try {
    sa = JSON.parse(rawSa) as ServiceAccountKey
    if (!sa.client_email || !sa.private_key) throw new Error('Invalid SA')
  } catch {
    sendJson(res, 500, { error: 'Format GOOGLE_SERVICE_ACCOUNT_JSON tidak valid' })
    return
  }

  let body
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: 'Payload tidak valid atau terlalu besar' })
    return
  }

  const rawDocId = (body.docId || '').trim()
  const docMatch = rawDocId.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  const docId = (docMatch ? docMatch[1] : rawDocId).trim()
  const targetDate = normalizeDateString(body.tanggal || '')

  if (!isValidDocId(docId) || !targetDate || !body.jenisIbadah?.trim()) {
    sendJson(res, 400, {
      error: 'docId valid, tanggal, dan jenisIbadah wajib diisi',
    })
    return
  }

  try {
    const token = await getGoogleAccessToken(sa)
    const allTabs = await fetchDocumentTabs(docId, token)
    const candidates = normalizeTabCandidates(body.jenisIbadah)
    const matchedTab = allTabs.find((t) => {
      const title = (t.tabProperties?.title || '').toUpperCase().trim()
      if (!title || title === 'TAB 1' || title.includes('TEMPLATE')) return false
      return candidates.some((c) => title === c || title.includes(c))
    })

    if (!matchedTab?.tabProperties?.tabId) {
      sendJson(res, 404, {
        error: `Tab "${body.jenisIbadah}" tidak ditemukan di Google Docs.`,
      })
      return
    }

    const tabId = matchedTab.tabProperties.tabId
    const tabTitle = matchedTab.tabProperties.title || body.jenisIbadah
    const tableElement = (matchedTab.documentTab?.body?.content ?? []).find(
      (el) => Boolean(el.table)
    ) as DocTableElement | undefined

    if (!tableElement?.table?.tableRows) {
      sendJson(res, 404, {
        error: `Tabel pencatatan tidak ditemukan di tab ${tabTitle}.`,
      })
      return
    }

    const rows = tableElement.table.tableRows
    const matchedIndices = findMatchingRowIndices(rows, targetDate, body.waktu)

    if (matchedIndices.length === 0) {
      sendJson(res, 404, {
        error: `Catatan tanggal ${targetDate} tidak ditemukan di tab ${tabTitle}.`,
      })
      return
    }

    // 1. Delete matching table row(s) cleanly without collapsing the table
    const deleteRequests = buildRowDeletionRequests(
      tabId,
      tableElement.startIndex ?? 0,
      rows.length,
      matchedIndices
    )
    await batchUpdateDoc(docId, token, deleteRequests)

    // 2. Re-fetch document to get fresh indices, renumber No (1, 2, 3...) & re-apply 510pt layout
    // Wrapped separately so a transient post-delete quota/network blip never reports deletion as failed
    let remainingRows = Math.max(0, rows.length - matchedIndices.length - 1)
    let cleanupWarning: string | undefined
    try {
      const refreshedTabs = await fetchDocumentTabs(docId, token)
      const refreshedTab = refreshedTabs.find((t) => t.tabProperties?.tabId === tabId)
      const refreshedTable = (refreshedTab?.documentTab?.body?.content ?? []).find(
        (el) => Boolean(el.table)
      ) as DocTableElement | undefined

      const freshRows = refreshedTable?.table?.tableRows ?? []
      if (freshRows.length > 0 && refreshedTable) {
        remainingRows = Math.max(0, freshRows.length - 1)
        const cleanupRequests = buildRenumberAndLayoutRequests(
          tabId,
          refreshedTable.startIndex ?? 0,
          freshRows
        )
        await batchUpdateDoc(docId, token, cleanupRequests)
      }
    } catch (cleanupErr) {
      cleanupWarning =
        cleanupErr instanceof Error
          ? cleanupErr.message
          : 'Penomoran ulang tertunda sementara'
    }

    sendJson(res, 200, {
      ok: true,
      tab: tabTitle,
      deletedCount: matchedIndices.length,
      remainingRows,
      ...(cleanupWarning ? { cleanupWarning } : {}),
      deletedAt: new Date().toISOString(),
    })
  } catch (err) {
    sendJson(res, 500, {
      error:
        err instanceof Error
          ? err.message
          : 'Gagal menghapus baris di Google Docs',
    })
  }
}
