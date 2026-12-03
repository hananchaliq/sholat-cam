import type { IncomingMessage, ServerResponse } from 'node:http'

const RUNNER_REPO = 'hananchaliq/sholat-cam-runner'
const HISTORY_PATH = 'history.json'

interface PrayerRecord {
  sentAt: string
  waktu: string
  source: 'auto' | 'manual'
}

type PrayerHistoryMap = Record<string, Record<string, PrayerRecord>>

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'sholat-cam-history',
    'Content-Type': 'application/json',
  }
}

async function readJsonBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > 200_000) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    tanggal?: string
    jenisIbadah?: string
    waktu?: string
    source?: 'auto' | 'manual'
    checked?: boolean
  }
}

async function fetchHistoryFile(token: string): Promise<{
  history: PrayerHistoryMap
  sha: string | null
}> {
  const res = await fetch(
    `https://api.github.com/repos/${RUNNER_REPO}/contents/${HISTORY_PATH}`,
    { headers: ghHeaders(token) }
  )
  if (res.status === 404) {
    return { history: {}, sha: null }
  }
  if (!res.ok) {
    throw new Error(`GitHub history read failed (${res.status})`)
  }
  const data = (await res.json()) as { content?: string; sha?: string }
  const decoded = Buffer.from(data.content || '', 'base64').toString('utf8')
  return {
    history: (JSON.parse(decoded || '{}') as PrayerHistoryMap) ?? {},
    sha: data.sha ?? null,
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const token = process.env.GITHUB_RUNNER_TOKEN
  if (!token) {
    sendJson(res, 503, { error: 'Cloud history belum dikonfigurasi' })
    return
  }

  if (req.method === 'GET') {
    try {
      const { history } = await fetchHistoryFile(token)
      sendJson(res, 200, { ok: true, history })
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Gagal memuat riwayat cloud',
      })
    }
    return
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  let body
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: 'Payload tidak valid' })
    return
  }

  const tanggal = body.tanggal?.trim() || ''
  const jenisIbadah = body.jenisIbadah?.trim() || ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || !jenisIbadah) {
    sendJson(res, 400, { error: 'tanggal (YYYY-MM-DD) dan jenisIbadah wajib diisi' })
    return
  }

  try {
    const { history, sha } = await fetchHistoryFile(token)
    const nextDay = { ...(history[tanggal] ?? {}) }

    if (body.checked === false) {
      delete nextDay[jenisIbadah]
    } else {
      nextDay[jenisIbadah] = {
        sentAt: new Date().toISOString(),
        waktu: body.waktu?.trim() || '',
        source: body.source === 'manual' ? 'manual' : 'auto',
      }
    }

    const updatedHistory: PrayerHistoryMap = {
      ...history,
      [tanggal]: nextDay,
    }
    if (Object.keys(nextDay).length === 0) {
      delete updatedHistory[tanggal]
    }

    const putBody: Record<string, string> = {
      message: `chore(history): update ${tanggal} ${jenisIbadah}`,
      content: Buffer.from(JSON.stringify(updatedHistory, null, 2), 'utf8').toString('base64'),
    }
    if (sha) putBody.sha = sha

    const putRes = await fetch(
      `https://api.github.com/repos/${RUNNER_REPO}/contents/${HISTORY_PATH}`,
      {
        method: 'PUT',
        headers: ghHeaders(token),
        body: JSON.stringify(putBody),
      }
    )

    if (!putRes.ok) {
      const errTxt = await putRes.text()
      sendJson(res, 502, { error: `Gagal simpan riwayat cloud: ${errTxt.slice(0, 120)}` })
      return
    }

    sendJson(res, 200, { ok: true, history: updatedHistory })
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Gagal memperbarui riwayat cloud',
    })
  }
}
