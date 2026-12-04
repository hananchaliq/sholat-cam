import type { IncomingMessage, ServerResponse } from 'node:http'

const RUNNER_REPO = 'hananchaliq/sholat-cam-runner'
const SUBS_PATH = 'push-subs.json'

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'sholat-cam-push',
    'Content-Type': 'application/json',
  }
}

async function readJsonBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > 50_000) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const publicKey = process.env.VAPID_PUBLIC_KEY || ''

  if (req.method === 'GET') {
    if (!publicKey) {
      sendJson(res, 503, { error: 'VAPID_PUBLIC_KEY belum dikonfigurasi' })
      return
    }
    sendJson(res, 200, { publicKey })
    return
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  const token = process.env.GITHUB_RUNNER_TOKEN
  if (!token) {
    sendJson(res, 503, { error: 'Cloud runner belum dikonfigurasi' })
    return
  }

  let sub: { endpoint?: string; keys?: Record<string, string> }
  try {
    sub = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: 'Subscription JSON tidak valid' })
    return
  }

  if (!sub?.endpoint) {
    sendJson(res, 400, { error: 'Subscription endpoint wajib ada' })
    return
  }

  try {
    let subs: Array<{ endpoint: string; keys?: Record<string, string> }> = []
    let sha: string | null = null

    const getRes = await fetch(
      `https://api.github.com/repos/${RUNNER_REPO}/contents/${SUBS_PATH}`,
      { headers: ghHeaders(token) }
    )
    if (getRes.ok) {
      const data = (await getRes.json()) as { content?: string; sha?: string }
      sha = data.sha ?? null
      subs = JSON.parse(Buffer.from(data.content || '[]', 'base64').toString('utf8'))
    }

    const filtered = subs.filter((s) => s.endpoint !== sub.endpoint)
    filtered.push({ endpoint: sub.endpoint, keys: sub.keys })

    const putBody: Record<string, string> = {
      message: 'chore(push): register device subscription',
      content: Buffer.from(JSON.stringify(filtered, null, 2), 'utf8').toString('base64'),
    }
    if (sha) putBody.sha = sha

    const putRes = await fetch(
      `https://api.github.com/repos/${RUNNER_REPO}/contents/${SUBS_PATH}`,
      {
        method: 'PUT',
        headers: ghHeaders(token),
        body: JSON.stringify(putBody),
      }
    )
    if (!putRes.ok) {
      sendJson(res, 502, { error: 'Gagal menyimpan subscription ke cloud' })
      return
    }

    sendJson(res, 200, { ok: true })
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Gagal mendaftarkan notifikasi',
    })
  }
}
