import { execSync } from 'node:child_process'
import { chromium } from 'playwright'

console.log('Membuka sesi Chrome lokal untuk menyegarkan cookie Google...')
const ctx = await chromium.launchPersistentContext('./.google-session', {
  channel: 'chrome',
  headless: true,
  ignoreDefaultArgs: ['--enable-automation'],
})
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.goto(
  'https://docs.google.com/forms/d/e/1FAIpQLSefdAuxWBkJlyw6CN1jE0PHzDiXLge92vNKJy3xjHLGSxH4qw/viewform',
  { waitUntil: 'domcontentloaded' }
)
await page.waitForTimeout(1500)

if (page.url().includes('accounts.google.com')) {
  await ctx.close()
  console.error('Sesi lokal juga belum login. Jalankan "npm run login" terlebih dahulu.')
  process.exit(1)
}

const state = await ctx.storageState()
await ctx.close()

const stateB64 = Buffer.from(JSON.stringify(state), 'utf8').toString('base64')
const credOut = execSync('git credential fill', {
  input: 'protocol=https\nhost=github.com\n',
  encoding: 'utf8',
})
const passLine = credOut.split('\n').find((l) => l.startsWith('password='))
if (!passLine) {
  console.error('Token GitHub tidak ditemukan di Git Credential Manager.')
  process.exit(1)
}
const ghToken = passLine.slice('password='.length).trim()

// Upload fresh GOOGLE_COOKIES_B64 AND delete stale session.enc so Cloud Runner uses the fresh cookies
execSync(
  `python -c "import os, json, base64, urllib.request, urllib.error; from nacl import encoding, public; token=os.environ['GH_TK']; val=os.environ['CK_B64']; headers={'Authorization': f'Bearer {token}', 'Accept': 'application/vnd.github+json', 'User-Agent': 'sholat-cam'}; pk=json.loads(urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/hananchaliq/sholat-cam-runner/actions/secrets/public-key', headers=headers)).read().decode()); pub=public.PublicKey(pk['key'].encode(), encoding.Base64Encoder()); enc=base64.b64encode(public.SealedBox(pub).encrypt(val.encode())).decode(); urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/hananchaliq/sholat-cam-runner/actions/secrets/GOOGLE_COOKIES_B64', data=json.dumps({'encrypted_value': enc, 'key_id': pk['key_id']}).encode(), headers={**headers, 'Content-Type': 'application/json'}, method='PUT'));
try:
  meta=json.loads(urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/hananchaliq/sholat-cam-runner/contents/session.enc', headers=headers)).read().decode());
  urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/hananchaliq/sholat-cam-runner/contents/session.enc', data=json.dumps({'message': 'chore: clear stale session.enc', 'sha': meta['sha']}).encode(), headers={**headers, 'Content-Type': 'application/json'}, method='DELETE'));
  print('Cleared stale session.enc');
except urllib.error.HTTPError:
  pass
print('Cookie Cloud berhasil diperbarui!')"`,
  {
    stdio: 'inherit',
    env: { ...process.env, GH_TK: ghToken, CK_B64: stateB64 },
  }
)
