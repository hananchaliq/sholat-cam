import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { put, del } from '@vercel/blob'

const MAX_BODY_BYTES = 2_500_000

// Exact column widths summing to 510 pt (matches 612 pt page - 51 pt left - 51 pt right):
// No (34) | Tanggal (88) | Waktu (56) | Foto (182) | Catatan (150)
const TABLE_COL_WIDTHS_PT = [34, 88, 56, 182, 150] as const

interface ServiceAccountKey {
  client_email: string
  private_key: string
}

interface DocParagraphElement {
  textRun?: { content?: string }
}

interface DocTableCell {
  content?: Array<{
    startIndex?: number
    endIndex?: number
    paragraph?: {
      elements?: DocParagraphElement[]
    }
  }>
}

interface DocTableRow {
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

function extractCellText(cell?: DocTableCell): string {
  return (cell?.content ?? [])
    .flatMap((c) => c.paragraph?.elements ?? [])
    .map((e) => e.textRun?.content ?? '')
    .join('')
    .trim()
}

function normalizeDateKey(raw: string): string {
  const t = raw.trim()
  const ymd = t.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
  const dmy = t.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  return t
}

function normalizeTimeKey(raw: string): string {
  const m = raw.trim().match(/(\d{1,2})[:.](\d{2})/)
  if (!m) return '00:00'
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

function buildTableLayoutRequests(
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
    let tableElement = (matchedTab.documentTab?.body?.content ?? []).find((el) =>
      Boolean(el.table)
    ) as DocTableElement | undefined

    if (!tableElement?.table?.tableRows) {
      throw new Error(
        `Tabel pencatatan tidak ditemukan di tab ${matchedTab.tabProperties.title}`
      )
    }

    const rows = tableElement.table.tableRows
    const incomingDate = normalizeDateKey(body.tanggal || '')
    const incomingTime = normalizeTimeKey(body.waktu || '')
    const incomingSortKey = `${incomingDate}T${incomingTime}`

    // 3. Determine chronological insertion point (oldest -> newest by date then time)
    let insertBeforeIdx = -1
    let firstEmptyIdx = -1

    for (let i = 1; i < rows.length; i++) {
      const existingDateRaw = extractCellText(rows[i].tableCells?.[1])
      if (!existingDateRaw) {
        if (firstEmptyIdx === -1) firstEmptyIdx = i
        continue
      }
      const existingKey = `${normalizeDateKey(existingDateRaw)}T${normalizeTimeKey(
        extractCellText(rows[i].tableCells?.[2])
      )}`
      if (
        incomingDate &&
        existingKey > incomingSortKey &&
        insertBeforeIdx === -1
      ) {
        insertBeforeIdx = i
      }
    }

    let targetRowIdx = -1
    let needsRenumber = false

    if (insertBeforeIdx !== -1) {
      // Insert new row directly ABOVE the first newer date so table stays oldest->newest
      await batchUpdateDoc(docId, token, [
        {
          insertTableRow: {
            tableCellLocation: {
              tableStartLocation: {
                tabId,
                index: tableElement.startIndex ?? 0,
              },
              rowIndex: insertBeforeIdx,
              columnIndex: 0,
            },
            insertBelow: false,
          },
        },
      ])
      targetRowIdx = insertBeforeIdx
      needsRenumber = true
    } else if (firstEmptyIdx !== -1) {
      targetRowIdx = firstEmptyIdx
    } else {
      // All existing rows are filled; append below last row
      await batchUpdateDoc(docId, token, [
        {
          insertTableRow: {
            tableCellLocation: {
              tableStartLocation: {
                tabId,
                index: tableElement.startIndex ?? 0,
              },
              rowIndex: rows.length - 1,
              columnIndex: 0,
            },
            insertBelow: true,
          },
        },
      ])
      targetRowIdx = rows.length
      needsRenumber = true
    }

    // Re-fetch fresh indices after structural row insert
    if (needsRenumber) {
      allTabs = await fetchDocumentTabs(docId, token)
      matchedTab = allTabs.find((t) => t.tabProperties?.tabId === tabId)
      tableElement = (matchedTab?.documentTab?.body?.content ?? []).find((el) =>
        Boolean(el.table)
      ) as DocTableElement | undefined
    }

    const freshRows = tableElement?.table?.tableRows ?? []
    const targetRow = freshRows[targetRowIdx]
    const cells = targetRow?.tableCells ?? []

    // Build all text/image mutations sorted strictly by descending document index
    interface IndexedMutation {
      index: number
      request: Record<string, unknown>
    }
    const mutations: IndexedMutation[] = []

    const noteIdx = cells[4]?.content?.[0]?.startIndex
    const photoIdx = cells[3]?.content?.[0]?.startIndex
    const timeIdx = cells[2]?.content?.[0]?.startIndex
    const dateIdx = cells[1]?.content?.[0]?.startIndex

    if (typeof noteIdx === 'number' && body.catatan?.trim()) {
      mutations.push({
        index: noteIdx,
        request: {
          insertText: {
            location: { tabId, index: noteIdx },
            text: body.catatan.trim(),
          },
        },
      })
    }
    if (typeof photoIdx === 'number') {
      mutations.push({
        index: photoIdx,
        request: {
          insertInlineImage: {
            location: { tabId, index: photoIdx },
            uri: imageUri,
            objectSize: {
              width: { magnitude: 150, unit: 'PT' },
            },
          },
        },
      })
    }
    if (typeof timeIdx === 'number' && body.waktu) {
      mutations.push({
        index: timeIdx,
        request: {
          insertText: {
            location: { tabId, index: timeIdx },
            text: body.waktu,
          },
        },
      })
    }
    if (typeof dateIdx === 'number' && body.tanggal) {
      mutations.push({
        index: dateIdx,
        request: {
          insertText: {
            location: { tabId, index: dateIdx },
            text: body.tanggal,
          },
        },
      })
    }

    // Keep "No" column (col 0) cleanly numbered 1, 2, 3...
    for (let r = 1; r < freshRows.length; r++) {
      const noCell = freshRows[r]?.tableCells?.[0]
      const currentNo = extractCellText(noCell)
      const desiredNo = String(r)
      if (currentNo === desiredNo) continue

      const para = noCell?.content?.[0]
      const startIdx = para?.startIndex
      const endIdx = para?.endIndex
      if (typeof startIdx !== 'number') continue

      // Delete old number text (excluding trailing newline at endIdx - 1) then insert desiredNo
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
      mutations.push({
        index: startIdx,
        request: {
          insertText: {
            location: { tabId, index: startIdx },
            text: desiredNo,
          },
        },
      })
    }

    // Sort descending by document index; at equal index, delete must run BEFORE insert
    mutations.sort((a, b) => {
      if (b.index !== a.index) return b.index - a.index
      const aIsDelete = 'deleteContentRange' in a.request ? 0 : 1
      const bIsDelete = 'deleteContentRange' in b.request ? 0 : 1
      return aIsDelete - bIsDelete
    })

    const finalRequests: Array<Record<string, unknown>> = [
      ...mutations.map((m) => m.request),
      ...buildTableLayoutRequests(
        tabId,
        tableElement?.startIndex ?? 0,
        freshRows.length
      ),
    ]

    await batchUpdateDoc(docId, token, finalRequests)

    sendJson(res, 200, {
      ok: true,
      tab: matchedTab?.tabProperties?.title,
      rowNumber: targetRowIdx,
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
