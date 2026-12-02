import http from 'node:http'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SESSION_DIR = path.join(__dirname, '.google-session')
const PORT = Number(process.env.PORT || 8787)
const WORKER_SECRET = process.env.WORKER_SECRET || ''
const FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSefdAuxWBkJlyw6CN1jE0PHzDiXLge92vNKJy3xjHLGSxH4qw/viewform'

const jobs = new Map()

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, bypass-tunnel-reminder')
}

function sendJson(res, status, payload) {
  setCorsHeaders(res)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > 3_000_000) throw new Error('PAYLOAD_TOO_LARGE')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function selectRadioOption(page, optionText) {
  const radio = page.locator(`[role="radio"][data-value="${optionText}"]`).first()
  if ((await radio.count()) > 0) {
    await radio.click()
    return true
  }
  const byLabel = page.getByRole('radio', { name: optionText, exact: true }).first()
  if ((await byLabel.count()) > 0) {
    await byLabel.click()
    return true
  }
  return false
}

async function launchBrowserContext() {
  const channels = ['chrome', 'msedge', undefined]
  for (const channel of channels) {
    try {
      return await chromium.launchPersistentContext(SESSION_DIR, {
        ...(channel ? { channel } : {}),
        headless: true,
        viewport: { width: 1080, height: 900 },
        ignoreDefaultArgs: ['--enable-automation'],
      })
    } catch {
      continue
    }
  }
  throw new Error('Tidak ada browser Chrome/Edge/Chromium yang tersedia.')
}

async function submitToGoogleForm(payload) {
  const { namaSiswa, kelas, jenisKelamin, tanggal, waktu, jenisIbadah, photoBase64, fileName } =
    payload

  const tmpFile = path.join(
    os.tmpdir(),
    `sholatcam_${Date.now()}_${(fileName || 'foto.jpg').replace(/[^a-zA-Z0-9._-]/g, '_')}`
  )
  const cleanBase64 = String(photoBase64).replace(/^data:image\/\w+;base64,/, '')
  await fs.writeFile(tmpFile, Buffer.from(cleanBase64, 'base64'))

  const context = await launchBrowserContext()

  try {
    const page = context.pages()[0] ?? (await context.newPage())
    await page.goto(FORM_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForTimeout(1500)

    if (page.url().includes('accounts.google.com')) {
      throw new Error(
        'SESI_BELUM_LOGIN: Jalankan "npm run login" di folder worker untuk login Google 1x.'
      )
    }

    const textInput = page.locator('input[type="text"]').first()
    await textInput.waitFor({ state: 'visible', timeout: 15000 })
    await textInput.fill(String(namaSiswa))

    if (kelas) await selectRadioOption(page, kelas)
    if (jenisKelamin) await selectRadioOption(page, jenisKelamin)

    const dateInput = page.locator('input[type="date"]').first()
    if ((await dateInput.count()) > 0 && tanggal) {
      await dateInput.fill(tanggal)
    }

    const [hh = '12', mm = '00'] = String(waktu || '').split(':')
    const hourInput = page.locator('input[aria-label*="Jam"], input[aria-label*="Hour"]').first()
    const minInput = page.locator('input[aria-label*="Menit"], input[aria-label*="Minute"]').first()
    if ((await hourInput.count()) > 0 && (await minInput.count()) > 0) {
      await hourInput.fill(hh)
      await minInput.fill(mm)
    } else {
      const timeInput = page.locator('input[type="time"]').first()
      if ((await timeInput.count()) > 0) {
        await timeInput.fill(`${hh}:${mm}`)
      }
    }

    if (jenisIbadah) await selectRadioOption(page, jenisIbadah)

    const addFileBtn = page
      .locator(
        '[role="button"]:has-text("Add File"), [role="button"]:has-text("Add file"), [role="button"]:has-text("Tambahkan file"), [aria-label*="Add file" i], [aria-label*="Tambahkan file" i]'
      )
      .first()
    await addFileBtn.scrollIntoViewIfNeeded()
    await addFileBtn.click({ timeout: 15000 })

    const pickerIframe = page.locator('iframe[src*="docs.google.com/picker"]').first()
    const pickerFrame = page.frameLocator('iframe[src*="docs.google.com/picker"]')

    // Ensure Upload tab is active if visible
    const uploadTab = pickerFrame
      .locator('[role="tab"]:has-text("Upload"), [role="tab"]:has-text("Unggah")')
      .first()
    if ((await uploadTab.count()) > 0) {
      await uploadTab.click().catch(() => {})
    }

    const fileInput = pickerFrame.locator('input[type="file"]').first()
    await fileInput.waitFor({ state: 'attached', timeout: 15000 })
    await fileInput.setInputFiles(tmpFile)

    // Some Google Picker views require clicking Upload / Insert after selecting a file
    for (let i = 0; i < 6; i++) {
      const hidden = await pickerIframe.isHidden().catch(() => true)
      if (hidden) break
      const confirmBtn = pickerFrame
        .locator(
          'button:has-text("Upload"), button:has-text("Unggah"), button:has-text("Insert"), button:has-text("Sisipkan"), [role="button"]:has-text("Upload"), [role="button"]:has-text("Insert")'
        )
        .first()
      if ((await confirmBtn.count()) > 0 && (await confirmBtn.isEnabled().catch(() => false))) {
        await confirmBtn.click().catch(() => {})
      }
      await page.waitForTimeout(1500)
    }

    // Wait for Google Picker upload to complete and modal/backdrop to close
    await pickerIframe.waitFor({ state: 'hidden', timeout: 25000 })
    await page
      .locator('div.fFW7wc')
      .first()
      .waitFor({ state: 'hidden', timeout: 10000 })
      .catch(() => {})
    await page.waitForTimeout(800)

    if (payload.dryRun) {
      return { ok: true, dryRun: true, submittedAt: new Date().toISOString() }
    }

    const submitBtn = page
      .locator(
        'div[jsname="M2UYVd"][role="button"], [role="button"]:has-text("Submit"), [role="button"]:has-text("Kirim")'
      )
      .first()
    await submitBtn.scrollIntoViewIfNeeded()
    await submitBtn.click({ timeout: 15000 })

    await page.waitForSelector('text=/recorded|dicatat|tanggapan Anda/i', {
      timeout: 20000,
    })

    return { ok: true, submittedAt: new Date().toISOString() }
  } finally {
    await context.close()
    await fs.unlink(tmpFile).catch(() => {})
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res)
    res.statusCode = 204
    res.end()
    return
  }

  if (req.url === '/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, service: 'sholat-cam-worker' })
    return
  }

  if (req.url?.startsWith('/status/') && req.method === 'GET') {
    const jobId = req.url.slice('/status/'.length)
    const job = jobs.get(jobId)
    if (!job) {
      sendJson(res, 404, { error: 'Job tidak ditemukan' })
      return
    }
    sendJson(res, 200, job)
    return
  }

  if (req.url === '/submit' && req.method === 'POST') {
    if (WORKER_SECRET) {
      const auth = req.headers.authorization || ''
      if (auth !== `Bearer ${WORKER_SECRET}`) {
        sendJson(res, 401, { error: 'Unauthorized worker secret' })
        return
      }
    }

    try {
      const body = await readJsonBody(req)
      if (!body.namaSiswa || !body.photoBase64) {
        sendJson(res, 400, { error: 'namaSiswa dan photoBase64 wajib diisi' })
        return
      }

      const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      jobs.set(jobId, { status: 'processing', startedAt: new Date().toISOString() })

      // Run Playwright submission in background so mobile HTTP never times out
      submitToGoogleForm(body)
        .then((result) => {
          jobs.set(jobId, { status: 'done', ...result })
        })
        .catch((err) => {
          const rawMsg =
            err instanceof Error ? err.message : 'Gagal mengirim ke Google Form'
          const cleanMsg = rawMsg.replace(/\x1b\[[0-9;]*m/g, '')
          jobs.set(jobId, {
            status: 'error',
            error: cleanMsg,
          })
        })

      sendJson(res, 202, { ok: true, jobId, status: 'processing' })
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : 'Payload tidak valid',
      })
    }
    return
  }

  sendJson(res, 404, { error: 'Not found' })
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SholatCam Worker aktif di http://localhost:${PORT}`)
})
