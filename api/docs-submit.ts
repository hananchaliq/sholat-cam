import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 2_500_000

interface ServiceAccountKey {
  client_email: string
  private_key: string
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
      scope:
        'https://www.googleapis.com/auth/documents https://www.googleapis.com/auth/drive.file',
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
    throw new Error(`Gagal autentikasi Service Account (${res.status}): ${txt.slice(0, 120)}`)
  }
  const data = (await res.json()) as { access_token: string }
  return data.access_token
}

function normalizeTabName(prayer: string): string[] {
  const upper = prayer.toUpperCase().trim()
  if (upper === 'MAGHRIB') return ['MAGRIB', 'MAGHRIB']
  if (upper === "SHALAT JUM'AT") return ['DHUHUR', 'DZUHUR', "SHALAT JUM'AT", 'JUMAT']
  if (upper === 'DZUHUR') return ['DHUHUR', 'DZUHUR']
  return [upper]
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

  const docId = (body.docId || process.env.GOOGLE_DOCS_ID || '').trim()
  if (!docId || !body.photoBase64 || !body.jenisIbadah) {
    sendJson(res, 400, {
      error: 'docId, jenisIbadah, dan photoBase64 wajib diisi',
    })
    return
  }

  let token = ''
  let tempFileId = ''

  try {
    token = await getGoogleAccessToken(sa)

    // 1. Upload temporary image to Google Drive
    const cleanBase64 = String(body.photoBase64).replace(
      /^data:image\/\w+;base64,/,
      ''
    )
    const imgBuffer = Buffer.from(cleanBase64, 'base64')
    const boundary = `sholatcam_${Date.now()}`
    const metadata = JSON.stringify({
      name: body.fileName || `sholat_${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
    })

    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`
      ),
      imgBuffer,
      Buffer.from(`\r\n--${boundary}--`),
    ])

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    )
    if (!uploadRes.ok) {
      throw new Error(`Gagal upload sementara ke Drive (${uploadRes.status})`)
    }
    const uploaded = (await uploadRes.json()) as { id: string }
    tempFileId = uploaded.id

    // Make temporary file readable so Google Docs insertInlineImage can fetch it
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${tempFileId}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      }
    )

    const imageUri = `https://drive.google.com/uc?export=view&id=${tempFileId}`

    // 2. Fetch Google Docs with tabs
    const docRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?includeTabsContent=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (!docRes.ok) {
      const txt = await docRes.text()
      throw new Error(
        `Gagal membaca Google Docs (${docRes.status}). Pastikan Docs sudah di-Share ke ${sa.client_email}: ${txt.slice(0, 100)}`
      )
    }

    const docData = (await docRes.json()) as {
      tabs?: Array<{
        tabProperties?: { tabId?: string; title?: string }
        documentTab?: { body?: { content?: Array<Record<string, unknown>> } }
      }>
    }

    const candidates = normalizeTabName(body.jenisIbadah)
    const matchedTab = (docData.tabs ?? []).find((t) => {
      const title = (t.tabProperties?.title || '').toUpperCase().trim()
      return candidates.some((c) => title.includes(c))
    })

    if (!matchedTab?.tabProperties?.tabId) {
      throw new Error(
        `Tab "${body.jenisIbadah}" tidak ditemukan di Google Docs.`
      )
    }

    const tabId = matchedTab.tabProperties.tabId
    const content = matchedTab.documentTab?.body?.content ?? []
    const tableElement = content.find((el) => Boolean(el.table)) as
      | {
          startIndex?: number
          table?: {
            tableRows?: Array<{
              tableCells?: Array<{
                content?: Array<{
                  startIndex?: number
                  paragraph?: {
                    elements?: Array<{ textRun?: { content?: string } }>
                  }
                }>
              }>
            }>
          }
        }
      | undefined

    if (!tableElement?.table?.tableRows) {
      throw new Error(`Tabel pencatatan tidak ditemukan di tab ${matchedTab.tabProperties.title}`)
    }

    // Find first empty row (skipping header row 0) where Tanggal (col 1) is empty
    const rows = tableElement.table.tableRows
    let targetRow = rows.slice(1).find((row) => {
      const dateCell = row.tableCells?.[1]
      const text = (dateCell?.content ?? [])
        .flatMap((c) => c.paragraph?.elements ?? [])
        .map((e) => e.textRun?.content ?? '')
        .join('')
        .trim()
      return text.length === 0
    })

    if (!targetRow) {
      // Append a new row if all existing rows are filled
      const lastRowIdx = rows.length - 1
      await fetch(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                insertTableRow: {
                  tableCellLocation: {
                    tableStartLocation: {
                      tabId,
                      index: tableElement.startIndex ?? 0,
                    },
                    rowIndex: lastRowIdx,
                    columnIndex: 0,
                  },
                  insertBelow: true,
                },
              },
            ],
          }),
        }
      )

      const refreshed = await fetch(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?includeTabsContent=true`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      const refData = (await refreshed.json()) as typeof docData
      const refTab = (refData.tabs ?? []).find(
        (t) => t.tabProperties?.tabId === tabId
      )
      const refTable = (refTab?.documentTab?.body?.content ?? []).find((el) =>
        Boolean(el.table)
      ) as typeof tableElement | undefined
      const refRows = refTable?.table?.tableRows ?? []
      targetRow = refRows[refRows.length - 1]
    }

    const cells = targetRow?.tableCells ?? []
    const dateIdx = cells[1]?.content?.[0]?.startIndex
    const timeIdx = cells[2]?.content?.[0]?.startIndex
    const photoIdx = cells[3]?.content?.[0]?.startIndex
    const noteIdx = cells[4]?.content?.[0]?.startIndex

    // Insert in reverse index order so earlier indices don't shift!
    const requests: Array<Record<string, unknown>> = []
    if (typeof noteIdx === 'number' && body.catatan?.trim()) {
      requests.push({
        insertText: {
          location: { tabId, index: noteIdx },
          text: body.catatan.trim(),
        },
      })
    }
    if (typeof photoIdx === 'number') {
      requests.push({
        insertInlineImage: {
          location: { tabId, index: photoIdx },
          uri: imageUri,
          objectSize: {
            width: { magnitude: 110, unit: 'PT' },
          },
        },
      })
    }
    if (typeof timeIdx === 'number' && body.waktu) {
      requests.push({
        insertText: {
          location: { tabId, index: timeIdx },
          text: body.waktu,
        },
      })
    }
    if (typeof dateIdx === 'number' && body.tanggal) {
      requests.push({
        insertText: {
          location: { tabId, index: dateIdx },
          text: body.tanggal,
        },
      })
    }

    const updateRes = await fetch(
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

    if (!updateRes.ok) {
      const txt = await updateRes.text()
      throw new Error(`Gagal menulis ke Google Docs (${updateRes.status}): ${txt.slice(0, 140)}`)
    }

    sendJson(res, 200, {
      ok: true,
      tab: matchedTab.tabProperties.title,
      submittedAt: new Date().toISOString(),
    })
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Gagal mengirim ke Google Docs',
    })
  } finally {
    // Always delete temporary file from Drive so no duplicate files remain
    if (token && tempFileId) {
      await fetch(
        `https://www.googleapis.com/drive/v3/files/${tempFileId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      ).catch(() => {})
    }
  }
}
