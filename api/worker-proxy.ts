import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 2_500_000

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
    workerUrl?: string
    workerSecret?: string
    payload?: Record<string, unknown>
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

  let body
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: 'Payload tidak valid atau terlalu besar' })
    return
  }

  const rawUrl = body.workerUrl?.trim()
  if (!rawUrl || !rawUrl.startsWith('https://')) {
    sendJson(res, 400, { error: 'Worker URL harus diawali https://' })
    return
  }

  try {
    const endpoint = `${rawUrl.replace(/\/+$/, '')}/submit`
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'SholatCam-Worker-Proxy/1.0',
      'bypass-tunnel-reminder': 'true',
    }
    if (body.workerSecret?.trim()) {
      headers.Authorization = `Bearer ${body.workerSecret.trim()}`
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body.payload ?? {}),
    })

    const text = await upstream.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { error: text.slice(0, 200) || `Upstream error (${upstream.status})` }
    }

    sendJson(res, upstream.status, parsed)
  } catch (err) {
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? `Gagal menghubungi Worker: ${err.message}`
          : 'Gagal menghubungi Worker',
    })
  }
}
