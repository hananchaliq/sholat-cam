import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SESSION_DIR = path.join(__dirname, '.google-session')
const FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSefdAuxWBkJlyw6CN1jE0PHzDiXLge92vNKJy3xjHLGSxH4qw/viewform'

function findBrowserExecutable() {
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
  ]
  return candidates.find((p) => p && fs.existsSync(p)) || null
}

const exe = findBrowserExecutable()
if (!exe) {
  console.error('Google Chrome atau Microsoft Edge tidak ditemukan di sistem ini.')
  process.exit(1)
}

fs.mkdirSync(SESSION_DIR, { recursive: true })

console.log('Membuka Chrome/Edge normal (tanpa mode otomasi Playwright)...')
console.log('Silakan login Google seperti biasa sampai form sekolah terbuka, lalu tutup jendela browser.')

const child = spawn(
  exe,
  [
    `--user-data-dir=${SESSION_DIR}`,
    '--no-first-run',
    '--no-default-browser-check',
    FORM_URL,
  ],
  { stdio: 'inherit' }
)

child.on('exit', () => {
  console.log('Sesi Google tersimpan di:', SESSION_DIR)
})
