import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SESSION_DIR = path.join(__dirname, '.google-session')
const FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSefdAuxWBkJlyw6CN1jE0PHzDiXLge92vNKJy3xjHLGSxH4qw/viewform'

console.log('Membuka browser untuk login akun Google kamu (1x saja)...')
console.log('Setelah form Google terbuka dan terlihat normal, tutup jendela browser atau tekan Ctrl+C.')

const context = await chromium.launchPersistentContext(SESSION_DIR, {
  headless: false,
  viewport: { width: 1080, height: 800 },
})

const page = context.pages()[0] ?? (await context.newPage())
await page.goto(FORM_URL, { waitUntil: 'domcontentloaded' })

await new Promise((resolve) => {
  context.on('close', resolve)
})

console.log('Sesi Google tersimpan di:', SESSION_DIR)
