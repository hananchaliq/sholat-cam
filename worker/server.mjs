import http from 'node:http'
import { execFileSync } from 'node:child_process'
import fsSync from 'node:fs'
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

// Restore .google-session from GOOGLE_SESSION_B64 (tar.gz base64) on ephemeral cloud hosts
if (!fsSync.existsSync(SESSION_DIR) && process.env.GOOGLE_SESSION_B64) {
  try {
    const tmpTar = path.join(os.tmpdir(), 'google-session.tar.gz')
    fsSync.writeFileSync(tmpTar, Buffer.from(process.env.GOOGLE_SESSION_B64, 'base64'))
    fsSync.mkdirSync(SESSION_DIR, { recursive: true })
    execFileSync('tar', ['-xzf', tmpTar, '-C', SESSION_DIR])
    fsSync.unlinkSync(tmpTar)
    console.log('Restored .google-session from GOOGLE_SESSION_B64')
  } catch (err) {
    console.error('Failed to restore GOOGLE_SESSION_B64:', err)
  }
}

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
    if ((await radio.getAttribute('aria-checked')) === 'true') return true
    await radio.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    await radio.click({ timeout: 5000 })
    return true
  }
  const byLabel = page.getByRole('radio', { name: optionText, exact: true }).first()
  if ((await byLabel.count()) > 0) {
    if ((await byLabel.getAttribute('aria-checked')) === 'true') return true
    await byLabel.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    await byLabel.click({ timeout: 5000 })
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

async function submitToGoogleForm(payload, onProgress = () => {}) {
  const { namaSiswa, kelas, jenisKelamin, tanggal, waktu, jenisIbadah, photoBase64, fileName } =
    payload

  onProgress('preparing_browser')
  const tmpFile = path.join(
    os.tmpdir(),
    `sholatcam_${Date.now()}_${(fileName || 'foto.jpg').replace(/[^a-zA-Z0-9._-]/g, '_')}`
  )
  const cleanBase64 = String(photoBase64).replace(/^data:image\/\w+;base64,/, '')
  await fs.writeFile(tmpFile, Buffer.from(cleanBase64, 'base64'))

  const context = await launchBrowserContext()

  if (process.env.GOOGLE_COOKIES_B64) {
    try {
      const cookiesJson = Buffer.from(process.env.GOOGLE_COOKIES_B64, 'base64').toString('utf8')
      const cookies = JSON.parse(cookiesJson)
      if (Array.isArray(cookies) && cookies.length > 0) {
        await context.addCookies(cookies)
      }
    } catch (err) {
      console.error('Failed to load GOOGLE_COOKIES_B64:', err)
    }
  }

  try {
    onProgress('opening_form')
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

    // If a previous interrupted run left a draft file attached (max 1 file), remove the file chip directly
    const removeFileBtn = page
      .locator('[role="button"][aria-label*="Remove" i], [role="button"][aria-label*="Hapus" i]')
      .first()
    if ((await removeFileBtn.count()) > 0 && (await removeFileBtn.isVisible().catch(() => false))) {
      await removeFileBtn.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
      await removeFileBtn.click({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(800)
    }

    onProgress('filling_fields')
    await textInput.fill(String(namaSiswa), { timeout: 5000 })

    onProgress('filling_kelas')
    if (kelas) await selectRadioOption(page, kelas)
    onProgress('filling_gender')
    if (jenisKelamin) await selectRadioOption(page, jenisKelamin)

    onProgress('filling_date')
    const dateInput = page.locator('input[type="date"]').first()
    if ((await dateInput.count()) > 0 && tanggal) {
      await dateInput.fill(tanggal, { timeout: 5000 })
    }

    onProgress('filling_time')
    const [hh = '12', mm = '00'] = String(waktu || '').split(':')
    const hourInput = page.locator('input[aria-label*="Jam"], input[aria-label*="Hour"]').first()
    const minInput = page.locator('input[aria-label*="Menit"], input[aria-label*="Minute"]').first()
    if ((await hourInput.count()) > 0 && (await minInput.count()) > 0) {
      await hourInput.fill(hh, { timeout: 5000 })
      await minInput.fill(mm, { timeout: 5000 })
    } else {
      const timeInput = page.locator('input[type="time"]').first()
      if ((await timeInput.count()) > 0) {
        await timeInput.fill(`${hh}:${mm}`, { timeout: 5000 })
      }
    }

    onProgress('filling_prayer')
    if (jenisIbadah) await selectRadioOption(page, jenisIbadah)

    onProgress('opening_picker')
    const addFileBtn = page
      .locator(
        '[role="button"]:has-text("Add File"), [role="button"]:has-text("Add file"), [role="button"]:has-text("Tambahkan file"), [aria-label*="Add file" i], [aria-label*="Tambahkan file" i]'
      )
      .first()
    await addFileBtn.scrollIntoViewIfNeeded()
    await addFileBtn.click({ timeout: 15000 })

    const pickerIframe = page.locator('iframe[src*="docs.google.com/picker"]').first()
    const pickerFrame = page.frameLocator('iframe[src*="docs.google.com/picker"]')

    // Wait for Google Picker's UI ("Browse" button) to finish initializing before setting files
    await pickerFrame
      .locator('button:has-text("Browse"), [role="button"]:has-text("Browse"), button:has-text("Jelajahi")')
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => {})
    await page.waitForTimeout(800)

    const fileInput = pickerFrame.locator('input[type="file"]').first()
    await fileInput.waitFor({ state: 'attached', timeout: 15000 })
    onProgress('uploading_file')
    await fileInput.setInputFiles(tmpFile)

    // Google Picker uploads immediately on file selection and closes the iframe when done
    onProgress('waiting_picker_close')
    await pickerIframe.waitFor({ state: 'hidden', timeout: 30000 })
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
      submitToGoogleForm(body, (step) => {
        jobs.set(jobId, { status: 'processing', step, startedAt: new Date().toISOString() })
      })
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
