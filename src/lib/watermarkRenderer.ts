import type { LocationInfo } from '../types/ibadah'
import { latLngToTile } from './locationService'
import { formatWatermarkTimestamp } from './prayerDetector'

interface WatermarkOptions {
  location: LocationInfo | null
  capturedAt: Date
  note: string
  zoomFactor?: number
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
  const srcWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
  const srcHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight

  const canvas = document.createElement('canvas')
  canvas.width = srcWidth || 1080
  canvas.height = srcHeight || 1440

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia')

  const zoom = Math.max(1, options.zoomFactor ?? 1)
  if (zoom > 1 && srcWidth > 0 && srcHeight > 0) {
    const cropW = srcWidth / zoom
    const cropH = srcHeight / zoom
    const cropX = (srcWidth - cropW) / 2
    const cropY = (srcHeight - cropH) / 2
    ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height)
  } else {
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  }

  const pad = Math.round(canvas.width * 0.022)
  const cardHeight = Math.round(canvas.height * 0.21)
  const mapSize = Math.round(cardHeight * 0.96)
  const bottomY = canvas.height - pad - cardHeight
  const gap = Math.round(pad * 0.7)

  // Draw mini satellite map tile on the left
  const mapX = pad
  const mapY = bottomY + Math.round((cardHeight - mapSize) / 2)

  ctx.save()
  drawRoundedRect(ctx, mapX, mapY, mapSize, mapSize, Math.round(pad * 0.6))
  ctx.clip()

  let tileImg: HTMLImageElement | null = null
  if (options.location) {
    const tile = latLngToTile(
      options.location.latitude,
      options.location.longitude,
      16
    )
    const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tile.zoom}/${tile.y}/${tile.x}`
    tileImg = await loadTileImage(esriUrl)
  }

  if (tileImg) {
    ctx.drawImage(tileImg, mapX, mapY, mapSize, mapSize)
  } else {
    // Clean offline satellite-style fallback grid
    ctx.fillStyle = '#1C2822'
    ctx.fillRect(mapX, mapY, mapSize, mapSize)
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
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

  // Red GPS pin in the center of mini map
  drawPinMarker(
    ctx,
    mapX + mapSize / 2,
    mapY + mapSize / 2,
    Math.round(mapSize * 0.26)
  )
  ctx.restore()

  // Subtle white border around mini map
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = Math.max(1.5, canvas.width * 0.002)
  drawRoundedRect(ctx, mapX, mapY, mapSize, mapSize, Math.round(pad * 0.6))
  ctx.stroke()
  ctx.restore()

  // Right info card
  const infoX = mapX + mapSize + gap
  const infoW = canvas.width - infoX - pad
  const badgeH = Math.round(cardHeight * 0.17)
  const badgeW = Math.round(infoW * 0.38)
  const badgeX = infoX + infoW - badgeW
  const badgeY = bottomY - badgeH - Math.round(pad * 0.35)

  // "GPS Map Camera" pill badge above card (matching Image 2)
  ctx.save()
  ctx.fillStyle = 'rgba(12, 14, 16, 0.78)'
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(badgeH * 0.28))
  ctx.fill()

  const badgeFontSize = Math.max(11, Math.round(badgeH * 0.48))
  ctx.fillStyle = '#F8FAFC'
  ctx.font = `600 ${badgeFontSize}px "Plus Jakarta Sans", sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText('GPS Map Camera', badgeX + badgeW / 2, badgeY + badgeH / 2)
  ctx.restore()

  // Main translucent dark info card
  ctx.save()
  ctx.fillStyle = 'rgba(12, 14, 16, 0.74)'
  drawRoundedRect(ctx, infoX, bottomY, infoW, cardHeight, Math.round(pad * 0.7))
  ctx.fill()

  const innerPad = Math.round(pad * 0.85)
  const textX = infoX + innerPad
  const textMaxW = infoW - innerPad * 2

  const titleSize = Math.max(15, Math.round(cardHeight * 0.145))
  const bodySize = Math.max(11, Math.round(cardHeight * 0.095))

  const regionText = options.location?.regionTitle || 'Lokasi Perangkat, Indonesia'
  const addressText =
    options.location?.fullAddress || 'Koordinat GPS belum tersedia'
  const coordsText = options.location
    ? `Lat ${options.location.latitude.toFixed(6)}, Long ${options.location.longitude.toFixed(6)}`
    : 'Lat -, Long -'
  const timeText = formatWatermarkTimestamp(options.capturedAt)
  const noteText = `Note : ${options.note || 'Captured by SholatCam'}`

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'

  let cursorY = bottomY + innerPad * 0.85

  // Region Title (1-2 lines max)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`
  const titleLines = wrapTextLines(ctx, `${regionText} 🇮🇩`, textMaxW, 2)
  for (const line of titleLines) {
    ctx.fillText(line, textX, cursorY)
    cursorY += titleSize * 1.18
  }

  cursorY += bodySize * 0.25

  // Full Address (up to 2 lines)
  ctx.fillStyle = '#E2E8F0'
  ctx.font = `400 ${bodySize}px "Plus Jakarta Sans", sans-serif`
  const addrLines = wrapTextLines(ctx, addressText, textMaxW, 2)
  for (const line of addrLines) {
    ctx.fillText(line, textX, cursorY)
    cursorY += bodySize * 1.25
  }

  // Coordinates, Timestamp, Note
  ctx.fillText(coordsText, textX, cursorY)
  cursorY += bodySize * 1.28

  ctx.fillText(timeText, textX, cursorY)
  cursorY += bodySize * 1.28

  ctx.fillStyle = '#CBD5E1'
  ctx.fillText(noteText, textX, cursorY)
  ctx.restore()

  return canvas
}
