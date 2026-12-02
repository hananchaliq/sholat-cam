import exifr from 'exifr'

export interface ExifMetadataResult {
  capturedAt: Date
  latitude: number | null
  longitude: number | null
  hasExifDate: boolean
  hasExifGps: boolean
}

/**
 * Extracts capture date and GPS coordinates from an uploaded gallery image (JPEG/HEIC/PNG).
 * Falls back to file.lastModified when EXIF timestamp is unavailable.
 */
export async function readPhotoExif(file: File): Promise<ExifMetadataResult> {
  const fallbackDate = new Date(file.lastModified || Date.now())

  try {
    const parsed = await exifr.parse(file, {
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'GPSLatitude',
        'GPSLongitude',
        'latitude',
        'longitude',
      ],
    })

    if (!parsed) {
      return {
        capturedAt: fallbackDate,
        latitude: null,
        longitude: null,
        hasExifDate: false,
        hasExifGps: false,
      }
    }

    const rawDate =
      parsed.DateTimeOriginal ?? parsed.CreateDate ?? parsed.ModifyDate
    const parsedDate =
      rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
        ? rawDate
        : fallbackDate

    const lat = typeof parsed.latitude === 'number' ? parsed.latitude : null
    const lng = typeof parsed.longitude === 'number' ? parsed.longitude : null

    return {
      capturedAt: parsedDate,
      latitude: lat,
      longitude: lng,
      hasExifDate: rawDate instanceof Date && !Number.isNaN(rawDate.getTime()),
      hasExifGps: lat !== null && lng !== null,
    }
  } catch {
    return {
      capturedAt: fallbackDate,
      latitude: null,
      longitude: null,
      hasExifDate: false,
      hasExifGps: false,
    }
  }
}
