#!/usr/bin/env bash
set -euo pipefail

echo "=== Setup SholatCam Worker (24/7 VPS) ==="
sudo apt-get update -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git

if [ ! -d "$HOME/sholat-cam" ]; then
  git clone https://github.com/hananchaliq/sholat-cam.git "$HOME/sholat-cam"
fi

cd "$HOME/sholat-cam/worker"
npm ci --omit=dev
npx playwright install chromium --with-deps

sudo npm install -g pm2
read -rsp "Masukkan WORKER_SECRET (password rahasia): " WORKER_SECRET
echo ""
read -rsp "Paste GOOGLE_COOKIES_B64 (dari laptop): " GOOGLE_COOKIES_B64
echo ""

WORKER_SECRET="$WORKER_SECRET" GOOGLE_COOKIES_B64="$GOOGLE_COOKIES_B64" PORT=8787 \
  pm2 start server.mjs --name sholat-worker --update-env
pm2 save
pm2 startup

echo "=== Worker aktif di port 8787! ==="
echo "Untuk URL HTTPS instan, jalankan: npx --yes cloudflared tunnel --url http://localhost:8787"
