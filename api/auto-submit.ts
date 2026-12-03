import type { IncomingMessage, ServerResponse } from 'node:http'

const RUNNER_REPO = 'hananchaliq/sholat-cam-runner'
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
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
    string,
    unknown
  >
}

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'sholat-cam-cloud',
    'Content-Type': 'application/json',
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const token = process.env.GITHUB_RUNNER_TOKEN
  if (!token) {
    sendJson(res, 503, { error: 'Cloud runner belum dikonfigurasi di server' })
    return
  }

  // Poll job result: GET /api/auto-submit?jobId=...
  if (req.method === 'GET') {
    const reqUrl = new URL(req.url || '/', 'http://localhost')
    const jobId = reqUrl.searchParams.get('jobId')?.trim() || ''
    if (!/^[a-zA-Z0-9_-]+$/.test(jobId)) {
      sendJson(res, 400, { error: 'jobId tidak valid' })
      return
    }

    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${RUNNER_REPO}/contents/results/${jobId}.json`,
        { headers: ghHeaders(token) }
      )
      if (ghRes.status === 404) {
        sendJson(res, 200, { status: 'processing' })
        return
      }
      if (!ghRes.ok) {
        sendJson(res, 502, { error: `Gagal cek status (${ghRes.status})` })
        return
      }
      const fileData = (await ghRes.json()) as { content?: string }
      const decoded = Buffer.from(fileData.content || '', 'base64').toString('utf8')
      sendJson(res, 200, JSON.parse(decoded))
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Gagal cek status cloud runner',
      })
    }
    return
  }

  // Enqueue job: POST /api/auto-submit
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  let body: Record<string, unknown>
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: 'Payload tidak valid atau terlalu besar' })
    return
  }

  if (!body.namaSiswa || !body.photoBase64) {
    sendJson(res, 400, { error: 'namaSiswa dan photoBase64 wajib diisi' })
    return
  }

  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const jobContentB64 = Buffer.from(JSON.stringify(body), 'utf8').toString('base64')

  try {
    // 1. Write job payload to private runner repo
    const putRes = await fetch(
      `https://api.github.com/repos/${RUNNER_REPO}/contents/jobs/${jobId}.json`,
      {
        method: 'PUT',
        headers: ghHeaders(token),
        body: JSON.stringify({
          message: `chore: enqueue ${jobId}`,
          content: jobContentB64,
        }),
      }
    )

    if (!putRes.ok) {
      const errTxt = await putRes.text()
      sendJson(res, 502, { error: `Gagal membuat antrian cloud: ${errTxt.slice(0, 140)}` })
      return
    }

    // 2. Dispatch GitHub Actions Playwright workflow
    const dispatchRes = await fetch(
      `https://api.github.com/repos/${RUNNER_REPO}/actions/workflows/submit.yml/dispatches`,
      {
        method: 'POST',
        headers: ghHeaders(token),
        body: JSON.stringify({
          ref: 'main',
          inputs: { job_id: jobId },
        }),
      }
    )

    if (!dispatchRes.ok) {
      const errTxt = await dispatchRes.text()
      sendJson(res, 502, { error: `Gagal menjalankan cloud runner: ${errTxt.slice(0, 140)}` })
      return
    }

    sendJson(res, 202, { ok: true, jobId, status: 'processing', mode: 'cloud' })
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Gagal menghubungi cloud runner',
    })
  }
}
