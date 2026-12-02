export interface CompressedImageResult {
  blob: Blob
  dataUrl: string
  sizeBytes: number
  width: number
  height: number
}

const DEFAULT_MAX_BYTES = 950 * 1024 // 950 KB (safely under Google Form 1 MB limit)

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi gambar ke JPEG'))
          return
        }
        resolve(blob)
      },
      'image/jpeg',
      quality
    )
  })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Gagal membaca hasil kompresi'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Compresses an HTMLCanvasElement into a JPEG <= maxBytes by stepping down quality and dimensions.
 */
export async function compressCanvasToMaxBytes(
  sourceCanvas: HTMLCanvasElement,
  maxBytes: number = DEFAULT_MAX_BYTES
): Promise<CompressedImageResult> {
  let width = sourceCanvas.width
  let height = sourceCanvas.height

  // Cap initial longest edge at 1600px for crisp mobile clarity without bloat
  const maxDimension = 1600
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height)
    width = Math.round(width * ratio)
    height = Math.round(height * ratio)
  }

  let workingCanvas = document.createElement('canvas')
  workingCanvas.width = width
  workingCanvas.height = height
  const ctx = workingCanvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia')
  ctx.drawImage(sourceCanvas, 0, 0, width, height)

  let quality = 0.88
  let blob = await canvasToBlob(workingCanvas, quality)

  // Step 1: reduce JPEG quality
  while (blob.size > maxBytes && quality > 0.45) {
    quality -= 0.08
    blob = await canvasToBlob(workingCanvas, quality)
  }

  // Step 2: if still above limit, downscale resolution gently
  while (blob.size > maxBytes && width > 640) {
    width = Math.round(width * 0.82)
    height = Math.round(height * 0.82)
    const nextCanvas = document.createElement('canvas')
    nextCanvas.width = width
    nextCanvas.height = height
    const nextCtx = nextCanvas.getContext('2d')
    if (!nextCtx) break
    nextCtx.drawImage(workingCanvas, 0, 0, width, height)
    workingCanvas = nextCanvas
    blob = await canvasToBlob(workingCanvas, Math.max(quality, 0.55))
  }

  const dataUrl = await blobToDataUrl(blob)
  return {
    blob,
    dataUrl,
    sizeBytes: blob.size,
    width,
    height,
  }
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Format gambar tidak dapat dibaca browser'))
    }
    img.src = url
  })
}
