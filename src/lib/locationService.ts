import type { LocationInfo } from '../types/ibadah'

export function getCurrentCoordinates(): Promise<{
  latitude: number
  longitude: number
}> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation tidak didukung di browser ini'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        })
      },
      (err) => {
        reject(new Error(err.message || 'Izin lokasi ditolak'))
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    )
  })
}

/**
 * Reverse geocodes coordinates using OpenStreetMap Nominatim.
 * Falls back gracefully to formatted coordinates when offline or rate-limited.
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<LocationInfo> {
  const fallback: LocationInfo = {
    latitude,
    longitude,
    regionTitle: 'Lokasi Terdeteksi, Indonesia',
    fullAddress: `Lat ${latitude.toFixed(6)}, Long ${longitude.toFixed(6)}`,
    countryCode: 'ID',
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&accept-language=id`

    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    })

    if (!response.ok) return fallback
    const data = await response.json()
    const addr = data.address ?? {}

    const cityOrRegency =
      addr.city ||
      addr.county ||
      addr.regency ||
      addr.municipality ||
      addr.town ||
      addr.village ||
      'Indonesia'
    const state = addr.state || addr.region || ''
    const country = addr.country || 'Indonesia'

    const regionParts = [cityOrRegency, state, country].filter(Boolean)
    const regionTitle = regionParts.join(', ')

    return {
      latitude,
      longitude,
      regionTitle,
      fullAddress: data.display_name || fallback.fullAddress,
      countryCode: (addr.country_code || 'id').toUpperCase(),
    }
  } catch {
    return fallback
  }
}

/**
 * Converts lat/lng to Web Mercator slippy tile coordinates for mini satellite map rendering.
 */
export function latLngToTile(lat: number, lng: number, zoom: number) {
  const latRad = (lat * Math.PI) / 180
  const n = 2 ** zoom
  const xFloat = ((lng + 180) / 360) * n
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n

  return {
    x: Math.floor(xFloat),
    y: Math.floor(yFloat),
    offsetX: xFloat - Math.floor(xFloat),
    offsetY: yFloat - Math.floor(yFloat),
    zoom,
  }
}
