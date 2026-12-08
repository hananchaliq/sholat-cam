import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { put, del } from '@vercel/blob'

const MAX_BODY_BYTES = 2_500_000

// Exact column widths summing to 510 pt (matches 612 pt page - 51 pt left - 51 pt right):
// No (34) | Tanggal (88) | Waktu (56) | Foto (182) | Catatan (150)
export const TABLE_COL_WIDTHS_PT = [34, 88, 56, 182, 150] as const

interface ServiceAccountKey {
  client_email: string
  private_key: string
}

export interface DocParagraphElement {
  textRun?: { content?: string }
  inlineObjectElement?: { inlineObjectId?: string }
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

export interface DocTableElement {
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

export interface TableInsertionPlan {
  action: 'insert_before' | 'reuse_empty' | 'append'
  anchorRowIndex: number
  targetRowIdx: number
  needsRefetch: boolean
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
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
    catatan?: string
    photoBase64?: string
    fileName?: string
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
  const jwt = `${unsigned}.${signature}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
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

function normalizeTabCandidates(prayer: string): string[] {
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

function collectTabs(tabs?: DocTab[]): DocTab[] {
  const out: DocTab[] = []
  for (const t of tabs ?? []) {
    out.push(t)
    if (t.childTabs?.length) out.push(...collectTabs(t.childTabs))
  }
  return out
}

export function extractCellText(cell?: DocTableCell): string {
  return (cell?.content ?? [])
    .flatMap((c) => c.paragraph?.elements ?? [])
    .map((e) => e.textRun?.content ?? '')
    .join('')
    .replace(/\u200B/g, '')
    .trim()
}

function cellHasInlineObject(cell?: DocTableCell): boolean {
  return (cell?.content ?? []).some((c) =>
    (c.paragraph?.elements ?? []).some((e) => Boolean(e.inlineObjectElement))
  )
}

function isPlaceholderText(text: string): boolean {
  const cleaned = text.trim()
  return cleaned === '' || cleaned === '-' || cleaned === '—' || cleaned === '--:--'
}

export function normalizeDateKey(raw: string): string {
  const t = raw.trim()
  if (!t) return ''
  const ymd = t.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
  const dmy = t.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  const textMatch = t.match(/(\d{1,2})\s+([a-zA-Z]+),?\s+(\d{4})/)
  if (textMatch) {
    const [, d, monRaw, y] = textMatch
    const mon = MONTH_MAP[monRaw.toLowerCase()]
    if (mon) return `${y}-${mon}-${d.padStart(2, '0')}`
  }
  return ''
}

export function normalizeTimeKey(raw: string): string {
  const m = raw.trim().match(/(\d{1,2})[:.](\d{2})/)
  if (!m) return '00:00'
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

/**
 * Returns true if a data row already holds a date, time, photo, or note
 * (ignoring empty strings and placeholder dashes).
 */
export function isDataRowOccupied(row?: DocTableRow): boolean {
  if (!row?.tableCells) return false
  const dateText = extractCellText(row.tableCells[1])
  const timeText = extractCellText(row.tableCells[2])
  const hasPhoto = cellHasInlineObject(row.tableCells[3])
  const noteText = extractCellText(row.tableCells[4])
  return (
    !isPlaceholderText(dateText) ||
    !isPlaceholderText(timeText) ||
    hasPhoto ||
    !isPlaceholderText(noteText)
  )
}

/**
 * Selects the prayer log table inside a tab body (preferring a >= 4-column table
 * whose header includes Tanggal/Waktu, falling back to the first table).
 */
export function findPrayerLogTable(
  bodyContent?: Array<Record<string, unknown>>
): DocTableElement | undefined {
  const tables = (bodyContent ?? []).filter((el) =>
    Boolean(el.table)
  ) as unknown as DocTableElement[]
  if (tables.length === 0) return undefined

  const matched = tables.find((t) => {
    const headerCells = t.table?.tableRows?.[0]?.tableCells ?? []
    if (headerCells.length < 4) return false
    const headerText = headerCells.map((c) => extractCellText(c).toUpperCase()).join(' ')
    return headerText.includes('TANGGAL') || headerText.includes('WAKTU') || headerCells.length >= 5
  })
  return matched ?? tables[0]
}

/**
 * Plans chronological insertion (oldest -> newest).
 * When all existing rows are occupied (or table has only the header row),
 * automatically plans an `append` directly below the last row so the table expands seamlessly.
 */
export function planTableRowInsertion(
  rows: DocTableRow[],
  tanggal: string,
  waktu: string
): TableInsertionPlan {
  const incomingDate = normalizeDateKey(tanggal)
  const incomingTime = normalizeTimeKey(waktu)
  const incomingSortKey = `${incomingDate}T${incomingTime}`

  let insertBeforeIdx = -1
  let trailingEmptyIdx = -1

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    if (!isDataRowOccupied(row)) {
      if (trailingEmptyIdx === -1) trailingEmptyIdx = i
      continue
    }

    // Any empty row seen before an occupied row is NOT a trailing slot;
    // reset so newer dates are never written above older dates.
    trailingEmptyIdx = -1

    const existingDateRaw = extractCellText(row.tableCells?.[1])
    const existingDateNorm = normalizeDateKey(existingDateRaw)
    if (!existingDateNorm) continue

    const existingKey = `${existingDateNorm}T${normalizeTimeKey(
      extractCellText(row.tableCells?.[2])
    )}`
    if (
      incomingDate &&
      existingKey > incomingSortKey &&
      insertBeforeIdx === -1
    ) {
      insertBeforeIdx = i
    }
  }

  if (insertBeforeIdx !== -1) {
    return {
      action: 'insert_before',
      anchorRowIndex: insertBeforeIdx,
      targetRowIdx: insertBeforeIdx,
      needsRefetch: true,
    }
  }

  if (trailingEmptyIdx !== -1) {
    return {
      action: 'reuse_empty',
      anchorRowIndex: trailingEmptyIdx,
      targetRowIdx: trailingEmptyIdx,
      needsRefetch: false,
    }
  }

  // Table is full (or header-only): append a brand-new row below the last row
  const lastRowIdx = Math.max(0, rows.length - 1)
  return {
    action: 'append',
    anchorRowIndex: lastRowIdx,
    targetRowIdx: rows.length,
    needsRefetch: true,
  }
}

export function buildStructuralInsertRequest(
  tabId: string,
  tableStartIndex: number,
  plan: TableInsertionPlan
): Record<string, unknown> | null {
  if (plan.action === 'reuse_empty') return null
  return {
    insertTableRow: {
      tableCellLocation: {
        tableStartLocation: {
          tabId,
          index: tableStartIndex,
        },
        rowIndex: plan.anchorRowIndex,
        columnIndex: 0,
      },
      insertBelow: plan.action === 'append',
    },
  }
}

export function buildTableLayoutRequests(
  tabId: string,
  tableStartIndex: number,
  rowCount: number,
  columnCount = TABLE_COL_WIDTHS_PT.length
): Array<Record<string, unknown>> {
  const effectiveCols = Math.max(1, Math.min(TABLE_COL_WIDTHS_PT.length, columnCount))
  const reqs: Array<Record<string, unknown>> = TABLE_COL_WIDTHS_PT.slice(
    0,
    effectiveCols
  ).map((widthPt, colIdx) => ({
    updateTableColumnProperties: {
      tableStartLocation: { tabId, index: tableStartIndex },
      columnIndices: [colIdx],
      tableColumnProperties: {
        widthType: 'FIXED_WIDTH',
        width: { magnitude: widthPt, unit: 'PT' },
      },
      fields: 'width,widthType',
    },
  }))

  reqs.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { tabId, index: tableStartIndex },
          rowIndex: 0,
          columnIndex: 0,
        },
        rowSpan: rowCount,
        columnSpan: effectiveCols,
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

function getCellIndexBounds(cell?: DocTableCell): {
  startIdx?: number
  endIdx?: number
} {
  const content = cell?.content ?? []
  if (content.length === 0) return {}
  return {
    startIdx: content[0]?.startIndex,
    endIdx: content[content.length - 1]?.endIndex,
  }
}

export function buildRowWriteAndRenumberRequests(params: {
  tabId: string
  tableStartIndex: number
  freshRows: DocTableRow[]
  targetRowIdx: number
  tanggal: string
  waktu: string
  catatan: string
  imageUri: string
}): Array<Record<string, unknown>> {
  const {
    tabId,
    tableStartIndex,
    freshRows,
    targetRowIdx,
    tanggal,
    waktu,
    catatan,
    imageUri,
  } = params

  const targetRow = freshRows[targetRowIdx]
  const cells = targetRow?.tableCells ?? []

  interface IndexedMutation {
    index: number
    request: Record<string, unknown>
  }
  const mutations: IndexedMutation[] = []

  const replaceCellWithText = (cell: DocTableCell | undefined, text: string) => {
    const { startIdx, endIdx } = getCellIndexBounds(cell)
    if (typeof startIdx !== 'number') return
    if (typeof endIdx === 'number' && endIdx - 1 > startIdx) {
      mutations.push({
        index: startIdx,
        request: {
          deleteContentRange: {
            range: { tabId, startIndex: startIdx, endIndex: endIdx - 1 },
          },
        },
      })
    }
    if (text) {
      mutations.push({
        index: startIdx,
        request: {
          insertText: {
            location: { tabId, index: startIdx },
            text,
          },
        },
      })
    }
  }

  replaceCellWithText(cells[4], catatan.trim())

  const photoBounds = getCellIndexBounds(cells[3])
  if (typeof photoBounds.startIdx === 'number') {
    if (
      typeof photoBounds.endIdx === 'number' &&
      photoBounds.endIdx - 1 > photoBounds.startIdx
    ) {
      mutations.push({
        index: photoBounds.startIdx,
        request: {
          deleteContentRange: {
            range: {
              tabId,
              startIndex: photoBounds.startIdx,
              endIndex: photoBounds.endIdx - 1,
            },
          },
        },
      })
    }
    mutations.push({
      index: photoBounds.startIdx,
      request: {
        insertInlineImage: {
          location: { tabId, index: photoBounds.startIdx },
          uri: imageUri,
          objectSize: {
            width: { magnitude: 150, unit: 'PT' },
          },
        },
      },
    })
  }

  replaceCellWithText(cells[2], waktu)
  replaceCellWithText(cells[1], tanggal)

  // Keep "No" column (col 0) cleanly numbered 1, 2, 3... across ALL data rows (including newly added rows)
  for (let r = 1; r < freshRows.length; r++) {
    const noCell = freshRows[r]?.tableCells?.[0]
    const currentNo = extractCellText(noCell)
    const desiredNo = String(r)
    const cellParagraphCount = noCell?.content?.length ?? 0
    if (currentNo === desiredNo && cellParagraphCount <= 1) continue

    replaceCellWithText(noCell, desiredNo)
  }

  // Sort strictly descending by document index; at equal index, delete must run BEFORE insert
  mutations.sort((a, b) => {
    if (b.index !== a.index) return b.index - a.index
    const aIsDelete = 'deleteContentRange' in a.request ? 0 : 1
    const bIsDelete = 'deleteContentRange' in b.request ? 0 : 1
    return aIsDelete - bIsDelete
  })

  const colCount = freshRows[0]?.tableCells?.length ?? TABLE_COL_WIDTHS_PT.length

  return [
    ...mutations.map((m) => m.request),
    ...buildTableLayoutRequests(tabId, tableStartIndex, freshRows.length, colCount),
  ]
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
      `Gagal menulis ke Google Docs (${res.status}): ${txt.slice(0, 160)}`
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

  const rawDocId = (body.docId || process.env.GOOGLE_DOCS_ID || '').trim()
  const docMatch = rawDocId.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  const docId = (docMatch ? docMatch[1] : rawDocId).trim()
  if (!docId || !body.photoBase64 || !body.jenisIbadah) {
    sendJson(res, 400, {
      error: 'docId, jenisIbadah, dan photoBase64 wajib diisi',
    })
    return
  }

  let token = ''
  let tempBlobUrl = ''

  try {
    token = await getGoogleAccessToken(sa)

    // 1. Upload temporary image to Vercel Blob (public URL for Google Docs insertInlineImage)
    const cleanBase64 = String(body.photoBase64).replace(
      /^data:image\/\w+;base64,/,
      ''
    )
    const imgBuffer = Buffer.from(cleanBase64, 'base64')
    const safeName = (body.fileName || `sholat_${Date.now()}.jpg`).replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    )
    const blob = await put(`sholat-temp/${Date.now()}-${safeName}`, imgBuffer, {
      access: 'public',
      contentType: 'image/jpeg',
    })
    tempBlobUrl = blob.url
    const imageUri = blob.url

    // 2. Fetch Google Docs tabs & locate matching prayer tab
    let allTabs = await fetchDocumentTabs(docId, token)
    const candidates = normalizeTabCandidates(body.jenisIbadah)
    let matchedTab = allTabs.find((t) => {
      const title = (t.tabProperties?.title || '').toUpperCase().trim()
      if (!title || title === 'TAB 1' || title.includes('TEMPLATE')) return false
      return candidates.some((c) => title === c || title.includes(c))
    })

    if (!matchedTab?.tabProperties?.tabId) {
      throw new Error(
        `Tab "${body.jenisIbadah}" tidak ditemukan di Google Docs.`
      )
    }

    const tabId = matchedTab.tabProperties.tabId
    let tableElement = findPrayerLogTable(matchedTab.documentTab?.body?.content)

    if (!tableElement?.table?.tableRows) {
      throw new Error(
        `Tabel pencatatan tidak ditemukan di tab ${matchedTab.tabProperties.title}`
      )
    }

    const rows = tableElement.table.tableRows
    const plan = planTableRowInsertion(rows, body.tanggal || '', body.waktu || '')

    // 3. Insert a new row automatically whenever the table is full or inserting chronologically
    const structuralInsert = buildStructuralInsertRequest(
      tabId,
      tableElement.startIndex ?? 0,
      plan
    )
    if (structuralInsert) {
      await batchUpdateDoc(docId, token, [structuralInsert])
    }

    // Re-fetch fresh indices after structural row insert
    if (plan.needsRefetch) {
      allTabs = await fetchDocumentTabs(docId, token)
      matchedTab = allTabs.find((t) => t.tabProperties?.tabId === tabId)
      tableElement = findPrayerLogTable(matchedTab?.documentTab?.body?.content)
    }

    const freshRows = tableElement?.table?.tableRows ?? []
    if (!freshRows[plan.targetRowIdx]) {
      throw new Error(
        `Gagal menyiapkan baris #${plan.targetRowIdx} di tab ${matchedTab?.tabProperties?.title || body.jenisIbadah}`
      )
    }

    // 4. Write date/time/photo/note + sequentially number No (1, 2, 3...) + re-apply 510pt layout
    const finalRequests = buildRowWriteAndRenumberRequests({
      tabId,
      tableStartIndex: tableElement?.startIndex ?? 0,
      freshRows,
      targetRowIdx: plan.targetRowIdx,
      tanggal: body.tanggal || '',
      waktu: body.waktu || '',
      catatan: body.catatan || '',
      imageUri,
    })

    await batchUpdateDoc(docId, token, finalRequests)

    sendJson(res, 200, {
      ok: true,
      tab: matchedTab?.tabProperties?.title,
      rowNumber: plan.targetRowIdx,
      rowAdded: plan.action !== 'reuse_empty',
      totalRows: Math.max(0, freshRows.length - 1),
      submittedAt: new Date().toISOString(),
    })
  } catch (err) {
    sendJson(res, 500, {
      error:
        err instanceof Error
          ? err.message
          : 'Gagal mengirim ke Google Docs',
    })
  } finally {
    // Always delete temporary blob so no leftover files remain
    if (tempBlobUrl) {
      await del(tempBlobUrl).catch(() => {})
    }
  }
}
