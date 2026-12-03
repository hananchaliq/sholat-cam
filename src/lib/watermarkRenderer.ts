import type { LocationInfo } from '../types/ibadah'
import { latLngToTile } from './locationService'
import { formatWatermarkTimestamp } from './prayerDetector'

interface WatermarkOptions {
  location: LocationInfo | null
  capturedAt: Date
  note: string
  zoomFactor?: number
  aspectRatio?: '1:1' | '3:4' | '9:16'
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => resolve(null), 2500)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = url
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word
      if (lines.length === maxLines) break
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]
    if (ctx.measureText(last).width > maxWidth) {
      lines[maxLines - 1] = `${last.slice(0, -3)}...`
    }
  }
  return lines
}

function drawFrostedGlassRect(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  // Downscale-upscale blur works reliably on iOS Safari Canvas 2D where ctx.filter is ignored
  const scale = 0.08
  const sw = Math.max(8, Math.round(w * scale))
  const sh = Math.max(8, Math.round(h * scale))
  const blurCanvas = document.createElement('canvas')
  blurCanvas.width = sw
  blurCanvas.height = sh
  const bCtx = blurCanvas.getContext('2d')
  if (bCtx) {
    bCtx.imageSmoothingEnabled = true
    bCtx.imageSmoothingQuality = 'high'
    bCtx.drawImage(sourceCanvas, x, y, w, h, 0, 0, sw, sh)
  }

  ctx.save()
  drawRoundedRect(ctx, x, y, w, h, r)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(blurCanvas, 0, 0, sw, sh, x, y, w, h)

  // Translucent white frosted glass tint
  const glassGrad = ctx.createLinearGradient(x, y, x + w, y + h)
  glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
  glassGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.16)')
  glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0.24)')
  ctx.fillStyle = glassGrad
  ctx.fillRect(x, y, w, h)
  ctx.restore()
}

function drawPinMarker(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save()
  ctx.fillStyle = '#EF4444'
  ctx.strokeStyle = '#FFFFFF'
  ctx.lineWidth = Math.max(1.5, size * 0.12)

  ctx.beginPath()
  ctx.arc(cx, cy - size * 0.32, size * 0.34, Math.PI, 0, false)
  ctx.bezierCurveTo(
    cx + size * 0.34,
    cy - size * 0.05,
    cx,
    cy + size * 0.36,
    cx,
    cy + size * 0.36
  )
  ctx.bezierCurveTo(
    cx,
    cy + size * 0.36,
    cx - size * 0.34,
    cy - size * 0.05,
    cx - size * 0.34,
    cy - size * 0.32
  )
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#7F1D1D'
  ctx.beginPath()
  ctx.arc(cx, cy - size * 0.32, size * 0.12, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/**
 * Renders a photo with a GPS Map Camera-style bottom overlay matching Image 2.
 */
export async function renderPhotoWithWatermark(
  source: HTMLVideoElement | HTMLImageElement,
  options: WatermarkOptions
): Promise<HTMLCanvasElement> {
  const rawW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
  const rawH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight

  const targetRatio =
    options.aspectRatio === '1:1'
      ? 1
      : options.aspectRatio === '9:16'
        ? 9 / 16
        : 3 / 4

  let outW = rawW || 1080
  let outH = Math.round(outW / targetRatio)
  if (rawH && outH > rawH) {
    outH = rawH
    outW = Math.round(outH * targetRatio)
  }

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia')

  const zoom = Math.max(1, options.zoomFactor ?? 1)
  const srcAspect = (rawW || 1) / (rawH || 1)
  let baseCropW = rawW || outW
  let baseCropH = rawH || outH
  if (srcAspect > targetRatio) {
    baseCropW = Math.round(baseCropH * targetRatio)
  } else {
    baseCropH = Math.round(baseCropW / targetRatio)
  }

  const cropW = baseCropW / zoom
  const cropH = baseCropH / zoom
  const cropX = ((rawW || outW) - cropW) / 2
  const cropY = ((rawH || outH) - cropH) / 2
  ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height)

  const pad = Math.round(canvas.width * 0.024)
  const cardHeight = Math.round(canvas.height * 0.225)
  const mapSize = Math.round(cardHeight * 0.88)
  const bottomY = canvas.height - pad - cardHeight
  const gap = Math.round(pad * 0.7)
  const cardRadius = Math.round(pad * 0.85)

  // Top-left: SholatCam forest-emerald camera icon
  const iconSize = Math.round(canvas.width * 0.085)
  const iconImg = await loadTileImage('/icon-192.png')
  if (iconImg) {
    ctx.save()
    drawRoundedRect(ctx, pad, pad, iconSize, iconSize, Math.round(iconSize * 0.24))
    ctx.clip()
    ctx.drawImage(iconImg, pad, pad, iconSize, iconSize)
    ctx.restore()
  }

  // Top-right: sholat.naan.my.id Dark Frosted Liquid Glass pill
  const siteFontSize = Math.max(11, Math.round(canvas.width * 0.022))
  ctx.font = `600 ${siteFontSize}px "Plus Jakarta Sans", sans-serif`
  const siteText = 'sholat.naan.my.id'
  const sitePillW = Math.round(ctx.measureText(siteText).width + pad * 1.4)
  const sitePillH = Math.round(siteFontSize * 1.9)
  const sitePillX = canvas.width - pad - sitePillW
  const sitePillY = pad

  ctx.save()
  drawRoundedRect(ctx, sitePillX, sitePillY, sitePillW, sitePillH, Math.round(sitePillH * 0.5))
  ctx.clip()
  ctx.filter = 'blur(12px) saturate(1.2)'
  ctx.drawImage(canvas, 0, 0)
  ctx.filter = 'none'
  ctx.fillStyle = 'rgba(24, 28, 32, 0.68)'
  ctx.fillRect(sitePillX, sitePillY, sitePillW, sitePillH)
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)'
  ctx.lineWidth = Math.max(1.2, canvas.width * 0.0016)
  drawRoundedRect(ctx, sitePillX, sitePillY, sitePillW, sitePillH, Math.round(sitePillH * 0.5))
  ctx.stroke()
  ctx.fillStyle = '#FFFFFF'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 1
  ctx.font = `600 ${siteFontSize}px "Plus Jakarta Sans", sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(siteText, sitePillX + sitePillW / 2, sitePillY + sitePillH / 2)
  ctx.restore()

  const glassX = pad
  const glassW = canvas.width - pad * 2
  const badgeH = Math.round(cardHeight * 0.17)
  const badgeW = Math.round(glassW * 0.31)
  const badgeX = glassX + glassW - badgeW
  const badgeY = bottomY - badgeH - Math.round(pad * 0.35)

  // Dark Frosted Liquid Glass pill badge ("GPS Map Hanan")
  ctx.save()
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(badgeH * 0.5))
  ctx.clip()
  ctx.filter = 'blur(14px) saturate(1.2)'
  ctx.drawImage(canvas, 0, 0)
  ctx.filter = 'none'
  const badgeGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY + badgeH)
  badgeGrad.addColorStop(0, 'rgba(24, 28, 32, 0.72)')
  badgeGrad.addColorStop(1, 'rgba(18, 22, 26, 0.62)')
  ctx.fillStyle = badgeGrad
  ctx.fillRect(badgeX, badgeY, badgeW, badgeH)
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.lineWidth = Math.max(1.2, canvas.width * 0.0018)
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(badgeH * 0.5))
  ctx.stroke()

  const badgeFontSize = Math.max(11, Math.round(badgeH * 0.48))
  ctx.fillStyle = '#FFFFFF'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 1
  ctx.font = `600 ${badgeFontSize}px "Plus Jakarta Sans", sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText('GPS Map Hanan', badgeX + badgeW / 2, badgeY + badgeH / 2)
  ctx.restore()

  // Main Dark Frosted Liquid Glass container (dark gray blur + edge specular rim)
  ctx.save()
  drawRoundedRect(ctx, glassX, bottomY, glassW, cardHeight, cardRadius)
  ctx.clip()
  ctx.filter = 'blur(16px) saturate(1.25)'
  ctx.drawImage(canvas, 0, 0)
  ctx.filter = 'none'

  const glassGrad = ctx.createLinearGradient(glassX, bottomY, glassX + glassW, bottomY + cardHeight)
  glassGrad.addColorStop(0, 'rgba(28, 32, 36, 0.72)')
  glassGrad.addColorStop(0.5, 'rgba(20, 24, 28, 0.64)')
  glassGrad.addColorStop(1, 'rgba(28, 32, 36, 0.70)')
  ctx.fillStyle = glassGrad
  ctx.fillRect(glassX, bottomY, glassW, cardHeight)
  ctx.restore()

  // Specular outer rim & top-left inner highlight (iOS Liquid Glass edge)
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)'
  ctx.lineWidth = Math.max(1.5, canvas.width * 0.0022)
  drawRoundedRect(ctx, glassX, bottomY, glassW, cardHeight, cardRadius)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
  ctx.lineWidth = Math.max(1, canvas.width * 0.0012)
  drawRoundedRect(
    ctx,
    glassX + 2,
    bottomY + 2,
    glassW - 4,
    cardHeight - 4,
    Math.max(4, cardRadius - 2)
  )
  ctx.stroke()
  ctx.restore()

  // Mini satellite map inside the Liquid Glass container (left), centered on exact GPS coordinate
  const mapX = glassX + Math.round(pad * 0.55)
  const mapY = bottomY + Math.round((cardHeight - mapSize) / 2)

  ctx.save()
  drawRoundedRect(ctx, mapX, mapY, mapSize, mapSize, Math.round(pad * 0.55))
  ctx.clip()

  let drewMap = false
  if (options.location) {
    const tile = latLngToTile(
      options.location.latitude,
      options.location.longitude,
      16
    )
    // Load 2x2 neighborhood so exact GPS coordinate sits dead center (50%, 50%)
    const dxStart = tile.offsetX < 0.5 ? -1 : 0
    const dyStart = tile.offsetY < 0.5 ? -1 : 0
    const centerInGridX = tile.offsetX - dxStart
    const centerInGridY = tile.offsetY - dyStart

    const tileCoords = [
      { dx: dxStart, dy: dyStart },
      { dx: dxStart + 1, dy: dyStart },
      { dx: dxStart, dy: dyStart + 1 },
      { dx: dxStart + 1, dy: dyStart + 1 },
    ]
    const imgs = await Promise.all(
      tileCoords.map((c) =>
        loadTileImage(
          `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tile.zoom}/${tile.y + c.dy}/${tile.x + c.dx}`
        )
      )
    )

    if (imgs.some(Boolean)) {
      drewMap = true
      const tileDrawSize = mapSize
      const originX = mapX + mapSize / 2 - centerInGridX * tileDrawSize
      const originY = mapY + mapSize / 2 - centerInGridY * tileDrawSize
      tileCoords.forEach((c, idx) => {
        const img = imgs[idx]
        if (!img) return
        const col = c.dx - dxStart
        const row = c.dy - dyStart
        ctx.drawImage(
          img,
          originX + col * tileDrawSize,
          originY + row * tileDrawSize,
          tileDrawSize,
          tileDrawSize
        )
      })
    }
  }

  if (!drewMap) {
    ctx.fillStyle = '#1C2822'
    ctx.fillRect(mapX, mapY, mapSize, mapSize)
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 1
    const step = mapSize / 4
    for (let i = 1; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(mapX + i * step, mapY)
      ctx.lineTo(mapX + i * step, mapY + mapSize)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(mapX, mapY + i * step)
      ctx.lineTo(mapX + mapSize, mapY + i * step)
      ctx.stroke()
    }
  }

  drawPinMarker(
    ctx,
    mapX + mapSize / 2,
    mapY + mapSize / 2,
    Math.round(mapSize * 0.26)
  )
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
  ctx.lineWidth = Math.max(1.5, canvas.width * 0.002)
  drawRoundedRect(ctx, mapX, mapY, mapSize, mapSize, Math.round(pad * 0.55))
  ctx.stroke()
  ctx.restore()

  // Metadata text inside Clear Liquid Glass card (right)
  const infoX = mapX + mapSize + gap
  const infoW = glassX + glassW - infoX - Math.round(pad * 0.55)
  const textX = infoX
  const textMaxW = infoW

  const titleSize = Math.max(14, Math.round(cardHeight * 0.135))
  const bodySize = Math.max(10, Math.round(cardHeight * 0.088))

  const regionText = options.location?.regionTitle || 'Lokasi Perangkat, Indonesia'
  const addressText =
    options.location?.fullAddress || 'Koordinat GPS belum tersedia'
  const coordsText = options.location
    ? `Lat ${options.location.latitude.toFixed(6)}, Long ${options.location.longitude.toFixed(6)}`
    : 'Lat -, Long -'
  const timeText = formatWatermarkTimestamp(options.capturedAt)
  const noteText = `Note : ${options.note || 'Captured by GPS Map Hanan'}`

  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)'
  ctx.shadowBlur = 5
  ctx.shadowOffsetY = 1

  let cursorY = bottomY + Math.round(pad * 0.65)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`
  const titleLines = wrapTextLines(ctx, `${regionText} 🇮🇩`, textMaxW, 2)
  for (const line of titleLines) {
    ctx.fillText(line, textX, cursorY)
    cursorY += titleSize * 1.18
  }

  cursorY += bodySize * 0.25

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
  ctx.font = `500 ${bodySize}px "Plus Jakarta Sans", sans-serif`
  const addrLines = wrapTextLines(ctx, addressText, textMaxW, 2)
  for (const line of addrLines) {
    ctx.fillText(line, textX, cursorY)
    cursorY += bodySize * 1.25
  }

  ctx.fillText(coordsText, textX, cursorY)
  cursorY += bodySize * 1.28

  ctx.fillText(timeText, textX, cursorY)
  cursorY += bodySize * 1.28

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.fillText(noteText, textX, cursorY)
  ctx.restore()

  return canvas
}
